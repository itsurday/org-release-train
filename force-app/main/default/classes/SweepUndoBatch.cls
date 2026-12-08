/**
 * Puts swept opportunities back, one sweep chunk per execute. A record is restored only if nobody
 * has changed it since the sweep: it is still Closed Lost and its modification time is the one the
 * sweep recorded. Every other record is left alone and counted as a conflict for a person to judge.
 */
// with sharing: undo never touches a record that its operator cannot see.
public with sharing class SweepUndoBatch implements Database.Batchable<SObject>, Database.Stateful {
    private static final String SWEPT_STAGE = 'Closed Lost';
    private static final Integer ERRORS_LENGTH = 32768;

    /** One entry of a sweep chunk's Records_JSON__c. */
    private class SweptRecord {
        private Id id;
        private String priorStage;
        private Datetime modAfter;
    }

    @TestVisible
    private static StaleSweepBatch.OpportunityWriter writer = new StaleSweepBatch.OpportunityWriter();

    private final Id undoRunId;
    private final Id sweepRunId;

    private Integer restored = 0;
    private Integer conflicts = 0;
    private Integer failed = 0;
    private Integer chunkIndex = 0;

    /**
     * @param undoRunId the Sweep_Run__c of kind UNDO that receives the results
     * @param sweepRunId the sweep to reverse
     */
    public SweepUndoBatch(Id undoRunId, Id sweepRunId) {
        this.undoRunId = undoRunId;
        this.sweepRunId = sweepRunId;
    }

    /**
     * @param context the batch context
     * @return the audit chunks of the sweep
     */
    public Database.QueryLocator start(Database.BatchableContext context) {
        Database.update(
            new Sweep_Run__c(
                Id = undoRunId,
                Status__c = 'Running',
                Started_At__c = System.now(),
                Apex_Job_Id__c = context.getJobId()
            ),
            AccessLevel.USER_MODE
        );
        return Database.getQueryLocator(
            [
                SELECT Records_JSON__c
                FROM Sweep_Chunk__c
                WHERE Sweep_Run__c = :sweepRunId
                WITH USER_MODE
                ORDER BY Chunk_Index__c
            ]
        );
    }

    /**
     * @param context the batch context
     * @param scope the sweep chunks to reverse
     */
    public void execute(Database.BatchableContext context, List<Sweep_Chunk__c> scope) {
        List<SweptRecord> swept = new List<SweptRecord>();
        Set<Id> sweptIds = new Set<Id>();
        for (Sweep_Chunk__c chunk : scope) {
            for (SweptRecord entry : (List<SweptRecord>) JSON.deserialize(chunk.Records_JSON__c, List<SweptRecord>.class)) {
                swept.add(entry);
                sweptIds.add(entry.id);
            }
        }
        // Locked, so that nobody can edit a row between the comparison and the write.
        Map<Id, Opportunity> current = new Map<Id, Opportunity>(
            [SELECT Id, StageName, LastModifiedDate FROM Opportunity WHERE Id IN :sweptIds WITH USER_MODE FOR UPDATE]
        );

        List<Id> conflicted = new List<Id>();
        List<Opportunity> changes = new List<Opportunity>();
        for (SweptRecord entry : swept) {
            Opportunity now = current.get(entry.id);
            if (now != null && now.StageName == SWEPT_STAGE && now.LastModifiedDate == entry.modAfter) {
                changes.add(new Opportunity(Id = entry.id, StageName = entry.priorStage, Closed_Reason__c = null));
            } else {
                conflicted.add(entry.id);
            }
        }
        record(changes, conflicted);
    }

    /**
     * Writes the counters and the final status to the undo run.
     *
     * @param context the batch context
     */
    public void finish(Database.BatchableContext context) {
        Database.update(
            new Sweep_Run__c(
                Id = undoRunId,
                Status__c = StaleSweepBatch.statusOfJob(context.getJobId()),
                Restored__c = restored,
                Conflicts__c = conflicts,
                Failed__c = failed,
                Finished_At__c = System.now()
            ),
            AccessLevel.USER_MODE
        );
    }

    /** Restores the unchanged rows and writes this execute's audit chunk. */
    private void record(List<Opportunity> changes, List<Id> conflicted) {
        List<String> errors = new List<String>();
        List<Database.SaveResult> results = writer.save(changes);
        for (Integer i = 0; i < results.size(); i++) {
            if (!results[i].isSuccess()) {
                errors.add(changes[i].Id + ': ' + StaleSweepBatch.describe(results[i].getErrors()));
            }
        }
        Integer saved = changes.size() - errors.size();
        restored += saved;
        conflicts += conflicted.size();
        failed += errors.size();
        chunkIndex++;
        Database.insert(
            new Sweep_Chunk__c(
                Sweep_Run__c = undoRunId,
                Chunk_Index__c = chunkIndex,
                Records_JSON__c = JSON.serialize(conflicted),
                Updated__c = saved,
                Failed__c = errors.size(),
                Errors__c = String.join(errors, '\n').abbreviate(ERRORS_LENGTH)
            ),
            AccessLevel.USER_MODE
        );
    }
}
