// with sharing: a sweep never touches a record that its operator cannot see.
public with sharing class StaleSweepBatch implements Database.Batchable<SObject>, Database.Stateful {
    /** The write to Opportunity. A test replaces it to make the database reject one row. */
    public virtual class OpportunityWriter {
        public virtual List<Database.SaveResult> save(List<Opportunity> records) {
            return Database.update(records, false, AccessLevel.USER_MODE);
        }
    }

    @TestVisible
    private static OpportunityWriter writer = new OpportunityWriter();

    public StaleSweepBatch(Id runId, String mode, Date cutoff, Integer maxRecords) {
    }

    public Database.QueryLocator start(Database.BatchableContext context) {
        return Database.getQueryLocator([SELECT Id FROM Opportunity WITH USER_MODE LIMIT 0]);
    }

    public void execute(Database.BatchableContext context, List<Opportunity> scope) {
    }

    public void finish(Database.BatchableContext context) {
    }

    @TestVisible
    private static String finalStatus(Integer failedChunks) {
        return null;
    }
}
