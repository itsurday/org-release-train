@IsTest
private with sharing class SweepUndoBatchTest {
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

    /** The platform allows one execute per test, so the batch is driven by hand, one chunk each. */
    private static Id undo(User caller, Id sweepRunId) {
        Sweep_Run__c run = new Sweep_Run__c(Kind__c = 'UNDO', Status__c = 'Queued', Undo_Of__c = sweepRunId);
        System.runAs(caller) {
            Database.insert(run, AccessLevel.USER_MODE);
            SweepUndoBatch batch = new SweepUndoBatch(run.Id, sweepRunId);
            Database.QueryLocatorIterator iterator = batch.start(new TestDataFactory.FakeContext()).iterator();
            while (iterator.hasNext()) {
                batch.execute(new TestDataFactory.FakeContext(), new List<Sweep_Chunk__c>{ (Sweep_Chunk__c) iterator.next() });
            }
            batch.finish(new TestDataFactory.FakeContext());
        }
        return run.Id;
    }

    private static Sweep_Run__c reload(Id runId) {
        return [SELECT Status__c, Restored__c, Conflicts__c, Failed__c FROM Sweep_Run__c WHERE Id = :runId WITH SYSTEM_MODE];
    }

    private static List<Sweep_Chunk__c> chunksOf(Id runId) {
        return [
            SELECT Chunk_Index__c, Records_JSON__c, Updated__c, Failed__c, Errors__c
            FROM Sweep_Chunk__c
            WHERE Sweep_Run__c = :runId
            WITH SYSTEM_MODE
            ORDER BY Chunk_Index__c
        ];
    }

    private static String stageOf(Id recordId) {
        return [SELECT StageName FROM Opportunity WHERE Id = :recordId WITH SYSTEM_MODE].StageName;
    }

    @IsTest
    static void restoresInBulkOneUndoChunkPerSweepChunk() {
        User caller = operator();
        TestDataFactory.staleOpportunities(2000, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);

        Test.startTest();
        Id undoRunId = undo(caller, sweepRunId);
        Test.stopTest();

        Assert.areEqual(
            2000,
            [SELECT COUNT() FROM Opportunity WHERE StageName = 'Prospecting' AND Closed_Reason__c = NULL WITH SYSTEM_MODE]
        );
        Sweep_Run__c result = reload(undoRunId);
        Assert.areEqual('Completed', result.Status__c);
        Assert.areEqual(2000, result.Restored__c);
        Assert.areEqual(0, result.Conflicts__c);
        List<Sweep_Chunk__c> chunks = chunksOf(undoRunId);
        Assert.areEqual(10, chunks.size());
        Assert.areEqual(10, chunks[9].Chunk_Index__c);
        Assert.areEqual(200, chunks[0].Updated__c);
        Assert.areEqual('[]', chunks[0].Records_JSON__c);
    }

    @IsTest
    static void reopenedAndDeletedRecordsAreConflicts() {
        User caller = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(3, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);
        // Even within the same second as the sweep, a changed stage is never overwritten.
        Database.update(new Opportunity(Id = records[0].Id, StageName = 'Closed Won'), AccessLevel.SYSTEM_MODE);
        Database.delete(records[1], AccessLevel.SYSTEM_MODE);

        Id undoRunId = undo(caller, sweepRunId);

        Assert.areEqual('Closed Won', stageOf(records[0].Id));
        Assert.areEqual('Prospecting', stageOf(records[2].Id));
        Sweep_Run__c result = reload(undoRunId);
        Assert.areEqual(1, result.Restored__c);
        Assert.areEqual(2, result.Conflicts__c);
        Assert.areEqual(0, result.Failed__c);
        String conflicted = chunksOf(undoRunId)[0].Records_JSON__c;
        Assert.isTrue(conflicted.contains(records[0].Id), conflicted);
        Assert.isTrue(conflicted.contains(records[1].Id), conflicted);
        Assert.isFalse(conflicted.contains(records[2].Id), conflicted);
    }

    @IsTest
    static void aRowTheDatabaseRejectsIsAFailureNotAConflict() {
        User caller = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(2, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);
        SweepUndoBatch.writer = new RejectingWriter(records[1].Id);

        Id undoRunId = undo(caller, sweepRunId);

        Assert.areEqual('Prospecting', stageOf(records[0].Id));
        Assert.areEqual('Closed Lost', stageOf(records[1].Id));
        Sweep_Run__c result = reload(undoRunId);
        Assert.areEqual(1, result.Restored__c);
        Assert.areEqual(0, result.Conflicts__c);
        Assert.areEqual(1, result.Failed__c);
        Sweep_Chunk__c chunk = chunksOf(undoRunId)[0];
        Assert.areEqual(1, chunk.Failed__c);
        Assert.isTrue(chunk.Errors__c.contains(records[1].Id), chunk.Errors__c);
    }
}
