@IsTest
private with sharing class StaleSweepBatchTest {
    private static final Integer CHUNK_SIZE = 200;

    private class FakeContext implements Database.BatchableContext {
        public Id getJobId() {
            return null;
        }

        public Id getChildJobId() {
            return null;
        }
    }

    /** Makes the database reject one row, by blanking a required field just before the write. */
    private class RejectingWriter extends StaleSweepBatch.OpportunityWriter {
        private final Id rejected;

        private RejectingWriter(Id rejected) {
            this.rejected = rejected;
        }

        public override List<Database.SaveResult> save(List<Opportunity> records) {
            for (Opportunity record : records) {
                if (record.Id == rejected) {
                    record.CloseDate = null;
                }
            }
            return super.save(records);
        }
    }

    private static User operator() {
        return TestDataFactory.createUser('Stale_Sweep_Operator');
    }

    private static Sweep_Run__c insertRun(String mode, Id ownerId) {
        Sweep_Run__c run = new Sweep_Run__c(Kind__c = 'SWEEP', Mode__c = mode, Status__c = 'Queued', OwnerId = ownerId);
        Database.insert(run, AccessLevel.SYSTEM_MODE);
        return run;
    }

    private static StaleSweepBatch newBatch(Sweep_Run__c run, Integer maxRecords) {
        Date cutoff = Date.today().addDays(-TestDataFactory.STALE_DAYS);
        return new StaleSweepBatch(run.Id, run.Mode__c, cutoff, maxRecords);
    }

    private static List<Opportunity> selected(StaleSweepBatch batch) {
        List<Opportunity> records = new List<Opportunity>();
        Database.QueryLocatorIterator iterator = batch.start(new FakeContext()).iterator();
        while (iterator.hasNext()) {
            records.add((Opportunity) iterator.next());
        }
        return records;
    }

    /** The platform allows one execute per test, so chunking is driven by hand. */
    private static void runInChunks(StaleSweepBatch batch, List<Opportunity> scope) {
        List<Opportunity> chunk = new List<Opportunity>();
        for (Opportunity record : scope) {
            chunk.add(record);
            if (chunk.size() == CHUNK_SIZE) {
                batch.execute(new FakeContext(), chunk);
                chunk = new List<Opportunity>();
            }
        }
        if (!chunk.isEmpty()) {
            batch.execute(new FakeContext(), chunk);
        }
        batch.finish(new FakeContext());
    }

    private static void sweep(User caller, Sweep_Run__c run) {
        System.runAs(caller) {
            StaleSweepBatch batch = newBatch(run, 25000);
            runInChunks(batch, selected(batch));
        }
    }

    private static Sweep_Run__c reload(Sweep_Run__c run) {
        return [
            SELECT Status__c, Candidates__c, Candidate_Amount__c, Updated__c, Failed__c
            FROM Sweep_Run__c
            WHERE Id = :run.Id
            WITH SYSTEM_MODE
        ];
    }

    private static List<Sweep_Chunk__c> chunksOf(Sweep_Run__c run) {
        return [
            SELECT Chunk_Index__c, Records_JSON__c, Updated__c, Failed__c, Errors__c
            FROM Sweep_Chunk__c
            WHERE Sweep_Run__c = :run.Id
            WITH SYSTEM_MODE
            ORDER BY Chunk_Index__c
        ];
    }

    private static Integer sweptCount() {
        return [
            SELECT COUNT()
            FROM Opportunity
            WHERE Closed_Reason__c = 'Stale - auto-closed' AND StageName = 'Closed Lost'
            WITH SYSTEM_MODE
        ];
    }

    /** One record for each way of not being stale. */
    private static List<Opportunity> healthyOpportunities(Id ownerId) {
        Date past = Date.today().addDays(-1);
        Date old = Date.today().addDays(-200);
        Date atThreshold = Date.today().addDays(-TestDataFactory.STALE_DAYS);
        List<Opportunity> records = new List<Opportunity>();
        records.addAll(TestDataFactory.opportunities(1, ownerId, 'Closed Won', past, old));
        records.addAll(TestDataFactory.opportunities(1, ownerId, 'Prospecting', past, atThreshold));
        records.addAll(TestDataFactory.opportunities(1, ownerId, 'Prospecting', Date.today(), old));
        records.addAll(TestDataFactory.opportunities(1, ownerId, 'Prospecting', past.addDays(30), old));
        records.addAll(TestDataFactory.opportunities(1, ownerId, 'Prospecting', past, null));
        return records;
    }

    private static Map<Id, Opportunity> snapshot(List<Opportunity> records) {
        return new Map<Id, Opportunity>(
            [
                SELECT StageName, Closed_Reason__c, LastModifiedDate
                FROM Opportunity
                WHERE Id IN :records
                WITH SYSTEM_MODE
            ]
        );
    }

    private static void assertUnchanged(Map<Id, Opportunity> before) {
        Map<Id, Opportunity> after = snapshot(before.values());
        for (Id recordId : before.keySet()) {
            Assert.areEqual(before.get(recordId), after.get(recordId));
        }
    }

    @IsTest
    static void applyClosesExactlyTheCandidatesInBulk() {
        User caller = operator();
        TestDataFactory.staleOpportunities(2000, caller.Id);
        Map<Id, Opportunity> healthy = snapshot(healthyOpportunities(caller.Id));
        Sweep_Run__c run = insertRun('APPLY', caller.Id);

        Test.startTest();
        sweep(caller, run);
        Test.stopTest();

        Assert.areEqual(2000, sweptCount());
        assertUnchanged(healthy);
        Sweep_Run__c result = reload(run);
        Assert.areEqual('Completed', result.Status__c);
        Assert.areEqual(2000, result.Candidates__c);
        Assert.areEqual(200000, result.Candidate_Amount__c);
        Assert.areEqual(2000, result.Updated__c);
        Assert.areEqual(0, result.Failed__c);
        List<Sweep_Chunk__c> chunks = chunksOf(run);
        Assert.areEqual(10, chunks.size());
        Assert.areEqual(10, chunks[9].Chunk_Index__c);
        Assert.areEqual(CHUNK_SIZE, chunks[0].Updated__c);
    }

    @IsTest
    static void chunkRecordsWhatUndoNeeds() {
        User caller = operator();
        Opportunity opportunity = TestDataFactory.staleOpportunities(1, caller.Id)[0];
        Sweep_Run__c run = insertRun('APPLY', caller.Id);

        sweep(caller, run);

        List<Object> rows = (List<Object>) JSON.deserializeUntyped(chunksOf(run)[0].Records_JSON__c);
        Map<String, Object> row = (Map<String, Object>) rows[0];
        Opportunity after = snapshot(new List<Opportunity>{ opportunity }).get(opportunity.Id);
        Assert.areEqual(opportunity.Id, (Id) row.get('id'));
        Assert.areEqual('Prospecting', row.get('priorStage'));
        Datetime modAfter = (Datetime) JSON.deserialize(JSON.serialize(row.get('modAfter')), Datetime.class);
        Assert.areEqual(after.LastModifiedDate, modAfter);
    }

    @IsTest
    static void dryRunCountsAndChangesNothing() {
        User caller = operator();
        Map<Id, Opportunity> stale = snapshot(TestDataFactory.staleOpportunities(5, caller.Id));
        healthyOpportunities(caller.Id);
        Sweep_Run__c run = insertRun('DRY_RUN', caller.Id);

        sweep(caller, run);

        assertUnchanged(stale);
        Assert.areEqual(0, sweptCount());
        Assert.areEqual(0, chunksOf(run).size());
        Sweep_Run__c result = reload(run);
        Assert.areEqual('Completed', result.Status__c);
        Assert.areEqual(5, result.Candidates__c);
        Assert.areEqual(500, result.Candidate_Amount__c);
        Assert.areEqual(0, result.Updated__c);
    }

    @IsTest
    static void selectionStopsAtTheRecordCap() {
        User caller = operator();
        TestDataFactory.staleOpportunities(5, caller.Id);
        Sweep_Run__c run = insertRun('DRY_RUN', caller.Id);
        System.runAs(caller) {
            Assert.areEqual(3, selected(newBatch(run, 3)).size());
        }
    }

    @IsTest
    static void rowsThatChangedOrVanishedAfterSelectionAreRecordedNotClosed() {
        User caller = operator();
        TestDataFactory.staleOpportunities(3, caller.Id);
        Sweep_Run__c run = insertRun('APPLY', caller.Id);
        StaleSweepBatch batch;
        List<Opportunity> scope;
        System.runAs(caller) {
            batch = newBatch(run, 25000);
            scope = selected(batch);
        }
        // Between selection and execute: one is deleted, one is won by a rep.
        Id deletedId = scope[0].Id;
        Id wonId = scope[1].Id;
        Database.delete(new Opportunity(Id = deletedId), AccessLevel.SYSTEM_MODE);
        Database.update(new Opportunity(Id = wonId, StageName = 'Closed Won'), AccessLevel.SYSTEM_MODE);

        System.runAs(caller) {
            runInChunks(batch, scope);
        }

        Assert.areEqual(1, sweptCount());
        Assert.areEqual('Closed Won', [SELECT StageName FROM Opportunity WHERE Id = :wonId WITH SYSTEM_MODE].StageName);
        Sweep_Run__c result = reload(run);
        Assert.areEqual(1, result.Updated__c);
        Assert.areEqual(2, result.Failed__c);
        Sweep_Chunk__c chunk = chunksOf(run)[0];
        Assert.areEqual(2, chunk.Failed__c);
        Assert.isTrue(chunk.Errors__c.contains(deletedId), chunk.Errors__c);
        Assert.isTrue(chunk.Errors__c.contains(wonId), chunk.Errors__c);
        Assert.isFalse(chunk.Records_JSON__c.contains(wonId), chunk.Records_JSON__c);
    }

    @IsTest
    static void aRowTheDatabaseRejectsDoesNotStopTheOthers() {
        User caller = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(2, caller.Id);
        Sweep_Run__c run = insertRun('APPLY', caller.Id);
        StaleSweepBatch.writer = new RejectingWriter(records[1].Id);

        sweep(caller, run);

        Assert.areEqual(1, sweptCount());
        Sweep_Chunk__c chunk = chunksOf(run)[0];
        Assert.areEqual(1, chunk.Updated__c);
        Assert.areEqual(1, chunk.Failed__c);
        Assert.isTrue(chunk.Errors__c.contains(records[1].Id), chunk.Errors__c);
        Assert.isTrue(chunk.Records_JSON__c.contains(records[0].Id), chunk.Records_JSON__c);
        Assert.isFalse(chunk.Records_JSON__c.contains(records[1].Id), chunk.Records_JSON__c);
    }

    @IsTest
    static void aJobWithFailedChunksIsReportedAsFailed() {
        Assert.areEqual('Completed', StaleSweepBatch.finalStatus(0));
        Assert.areEqual('Failed', StaleSweepBatch.finalStatus(1));
    }
}
