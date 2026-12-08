/**
 * Counts (DRY_RUN) or closes (APPLY) stale open opportunities, one audit chunk per execute.
 * Ordered by AccountId so that one account's deals mostly share a chunk, which limits contention
 * for the parent lock. Only counters are kept between executes.
 */
// with sharing: a sweep never touches a record that its operator cannot see.
public with sharing class StaleSweepBatch implements Database.Batchable<SObject>, Database.Stateful {
    private static final String CLOSED_STAGE = 'Closed Lost';
    private static final String CLOSED_REASON = 'Stale - auto-closed';
    private static final Integer ERRORS_LENGTH = 32768;

    /** The write to Opportunity. A test replaces it to make the database reject one row. */
    public virtual class OpportunityWriter {
        /**
         * @param records opportunities to update
         * @return one result per record, in the same order; a rejected row does not stop the others
         */
        public virtual List<Database.SaveResult> save(List<Opportunity> records) {
            return Database.update(records, false, AccessLevel.USER_MODE);
        }
    }

    @TestVisible
    private static OpportunityWriter writer = new OpportunityWriter();

    private final Id runId;
    private final Boolean apply;
    private final Date cutoff;
    private final Integer maxRecords;

    private Integer candidateCount = 0;
    private Decimal candidateAmount = 0;
    private Integer updated = 0;
    private Integer failed = 0;
    private Integer chunkIndex = 0;

    /**
     * @param runId the Sweep_Run__c that receives the results
     * @param mode DRY_RUN or APPLY
     * @param cutoff opportunities last touched before this date are stale
     * @param maxRecords the most records one run may select
     */
    public StaleSweepBatch(Id runId, String mode, Date cutoff, Integer maxRecords) {
        this.runId = runId;
        this.apply = mode == 'APPLY';
        this.cutoff = cutoff;
        this.maxRecords = maxRecords;
    }

    /**
     * @param context the batch context
     * @return the stale open opportunities, at most the record cap
     */
    public Database.QueryLocator start(Database.BatchableContext context) {
        Database.update(
            new Sweep_Run__c(
                Id = runId,
                Status__c = 'Running',
                Started_At__c = System.now(),
                Apex_Job_Id__c = context.getJobId()
            ),
            AccessLevel.USER_MODE
        );
        return candidates(cutoff, maxRecords);
    }

    /**
     * The selection of a sweep, also used by the post-deploy smoke tests.
     *
     * @param cutoff opportunities last touched before this date are stale
     * @param maxRecords the most records to select
     * @return the stale open opportunities that the running user can see
     */
    public static Database.QueryLocator candidates(Date cutoff, Integer maxRecords) {
        return Database.getQueryLocator(
            [
                SELECT Id, Amount
                FROM Opportunity
                WHERE IsClosed = FALSE AND CloseDate < TODAY AND Last_Customer_Touch__c < :cutoff
                WITH USER_MODE
                ORDER BY AccountId, Id
                LIMIT :maxRecords
            ]
        );
    }

    /**
     * @param context the batch context
     * @param scope the selected opportunities of this chunk
     */
    public void execute(Database.BatchableContext context, List<Opportunity> scope) {
        candidateCount += scope.size();
        for (Opportunity selected : scope) {
            candidateAmount += selected.Amount == null ? 0 : selected.Amount;
        }
        if (apply) {
            close(scope);
        }
    }

    /**
     * Writes the counters and the final status to the run.
     *
     * @param context the batch context
     */
    public void finish(Database.BatchableContext context) {
        Database.update(
            new Sweep_Run__c(
                Id = runId,
                Status__c = statusOfJob(context.getJobId()),
                Candidates__c = candidateCount,
                Candidate_Amount__c = candidateAmount,
                Updated__c = updated,
                Failed__c = failed,
                Finished_At__c = System.now()
            ),
            AccessLevel.USER_MODE
        );
    }

    /**
     * @param jobId the batch job that is finishing
     * @return the run status: Failed when any chunk of the job threw
     */
    public static String statusOfJob(Id jobId) {
        Integer failedChunks = 0;
        for (AsyncApexJob job : [SELECT NumberOfErrors FROM AsyncApexJob WHERE Id = :jobId WITH SYSTEM_MODE]) {
            failedChunks = job.NumberOfErrors;
        }
        return finalStatus(failedChunks);
    }

    /** A chunk that threw rolled back whole, so its rows are in no counter: the run is not complete. */
    @TestVisible
    private static String finalStatus(Integer failedChunks) {
        return failedChunks == 0 ? 'Completed' : 'Failed';
    }

    private void close(List<Opportunity> scope) {
        // Selection may be minutes old. Lock the rows that are still stale; leave the others alone.
        Map<Id, Opportunity> current = new Map<Id, Opportunity>(
            [
                SELECT Id, StageName
                FROM Opportunity
                WHERE Id IN :scope AND IsClosed = FALSE AND CloseDate < TODAY AND Last_Customer_Touch__c < :cutoff
                WITH USER_MODE
                FOR UPDATE
            ]
        );
        List<String> errors = new List<String>();
        List<Opportunity> changes = new List<Opportunity>();
        for (Opportunity selected : scope) {
            if (current.containsKey(selected.Id)) {
                changes.add(new Opportunity(Id = selected.Id, StageName = CLOSED_STAGE, Closed_Reason__c = CLOSED_REASON));
            } else {
                errors.add(selected.Id + ': skipped, deleted or no longer stale when its chunk ran');
            }
        }

        List<Id> closed = new List<Id>();
        List<Database.SaveResult> results = writer.save(changes);
        for (Integer i = 0; i < results.size(); i++) {
            if (results[i].isSuccess()) {
                closed.add(changes[i].Id);
            } else {
                errors.add(changes[i].Id + ': ' + describe(results[i].getErrors()));
            }
        }

        updated += closed.size();
        failed += errors.size();
        chunkIndex++;
        Database.insert(
            new Sweep_Chunk__c(
                Sweep_Run__c = runId,
                Chunk_Index__c = chunkIndex,
                Records_JSON__c = auditJson(closed, current),
                Updated__c = closed.size(),
                Failed__c = errors.size(),
                Errors__c = String.join(errors, '\n').abbreviate(ERRORS_LENGTH)
            ),
            AccessLevel.USER_MODE
        );
    }

    /**
     * The values undo needs: the stage before the sweep and the modification time after it. If a
     * closed row cannot be read back, this throws and the chunk rolls back: no close without audit.
     */
    private static String auditJson(List<Id> closed, Map<Id, Opportunity> before) {
        Map<Id, Opportunity> after = new Map<Id, Opportunity>(
            [SELECT Id, LastModifiedDate FROM Opportunity WHERE Id IN :closed WITH USER_MODE]
        );
        List<Map<String, Object>> rows = new List<Map<String, Object>>();
        for (Id recordId : closed) {
            rows.add(
                new Map<String, Object>{
                    'id' => recordId,
                    'priorStage' => before.get(recordId).StageName,
                    'modAfter' => after.get(recordId).LastModifiedDate
                }
            );
        }
        return JSON.serialize(rows);
    }

    /**
     * @param problems the errors of one rejected row
     * @return the errors as one line of text
     */
    public static String describe(List<Database.Error> problems) {
        List<String> texts = new List<String>();
        for (Database.Error problem : problems) {
            texts.add(problem.getStatusCode() + ' ' + problem.getMessage());
        }
        return String.join(texts, '; ');
    }
}
