/** Starts the undo of the latest apply sweep after checking the caller and the run. */
// with sharing: only a user who can see a run can ask to undo it.
public with sharing class SweepUndoService {
    /** One sweep chunk holds up to 200 opportunities, so one per execute keeps the usual volume. */
    private static final Integer CHUNKS_PER_EXECUTE = 1;

    /**
     * Records an undo run and starts the batch job for it. The feature flag is not checked: switching
     * the sweeper off must not also switch off the way back.
     *
     * @param sweepRunId the latest completed APPLY sweep
     * @return the Id of the new Sweep_Run__c of kind UNDO
     * @throws SweepNotAllowedException when the caller's permissions or the run forbid the undo
     */
    public static Id start(Id sweepRunId) {
        check(sweepRunId);

        Sweep_Run__c run = new Sweep_Run__c(Kind__c = 'UNDO', Status__c = 'Queued', Undo_Of__c = sweepRunId);
        Database.insert(run, AccessLevel.USER_MODE);
        Database.executeBatch(new SweepUndoBatch(run.Id, sweepRunId), CHUNKS_PER_EXECUTE);
        return run.Id;
    }

    private static void check(Id sweepRunId) {
        if (!FeatureManagement.checkPermission('Run_Stale_Sweep_Apply')) {
            refuse('Undo is not allowed: you do not have the custom permission Run_Stale_Sweep_Apply.');
        }
        if (!Schema.SObjectType.Sweep_Run__c.isCreateable()) {
            refuse('Undo is not allowed: you need the Stale_Sweep_Operator permission set.');
        }
        // Two requests for the same run queue up on this lock, so the second sees the first's undo run.
        List<Sweep_Run__c> locked = [SELECT Id FROM Sweep_Run__c WHERE Id = :sweepRunId WITH USER_MODE FOR UPDATE];
        List<Sweep_Run__c> latest = [
            SELECT Id
            FROM Sweep_Run__c
            WHERE Kind__c = 'SWEEP' AND Mode__c = 'APPLY' AND Status__c = 'Completed'
            WITH USER_MODE
            ORDER BY CreatedDate DESC, Name DESC
            LIMIT 1
        ];
        if (locked.isEmpty() || latest.isEmpty() || latest[0].Id != sweepRunId) {
            refuse('Only the latest completed APPLY sweep can be undone.');
        }
        if ([SELECT COUNT() FROM Sweep_Run__c WHERE Undo_Of__c = :sweepRunId WITH USER_MODE] > 0) {
            refuse('This sweep already has an undo run.');
        }
    }

    private static void refuse(String reason) {
        throw new SweepNotAllowedException(reason);
    }
}
