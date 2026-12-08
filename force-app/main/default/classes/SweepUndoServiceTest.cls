@IsTest
private with sharing class SweepUndoServiceTest {
    private static User operator() {
        return TestDataFactory.createUser('Stale_Sweep_Operator');
    }

    private static Id undo(User caller, Id sweepRunId) {
        Id undoRunId;
        System.runAs(caller) {
            Test.startTest();
            undoRunId = SweepUndoService.start(sweepRunId);
            Test.stopTest();
        }
        return undoRunId;
    }

    /** Asks for an undo as the user and checks that it is refused and creates no run. */
    private static void assertRefused(User caller, Id sweepRunId, String expectedText) {
        Integer undoRunsBefore = undoRunCount();
        String message;
        System.runAs(caller) {
            try {
                SweepUndoService.start(sweepRunId);
            } catch (SweepNotAllowedException refused) {
                message = refused.getMessage();
            }
        }
        Assert.isNotNull(message, 'The undo should have been refused');
        Assert.isTrue(message.contains(expectedText), message);
        Assert.areEqual(undoRunsBefore, undoRunCount());
    }

    private static Integer undoRunCount() {
        return [SELECT COUNT() FROM Sweep_Run__c WHERE Kind__c = 'UNDO' WITH SYSTEM_MODE];
    }

    private static Sweep_Run__c reload(Id runId) {
        return [
            SELECT
                Kind__c,
                Undo_Of__c,
                Status__c,
                Restored__c,
                Conflicts__c,
                Failed__c,
                Started_At__c,
                Finished_At__c,
                Apex_Job_Id__c
            FROM Sweep_Run__c
            WHERE Id = :runId
            WITH SYSTEM_MODE
        ];
    }

    private static Map<Id, Opportunity> current(List<Opportunity> records) {
        return new Map<Id, Opportunity>(
            [SELECT StageName, Closed_Reason__c FROM Opportunity WHERE Id IN :records WITH SYSTEM_MODE]
        );
    }

    @IsTest
    static void undoRestoresAllUntouchedRecords() {
        User caller = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(3, caller.Id);
        records[2].StageName = 'Qualification';
        Database.update(records[2], AccessLevel.SYSTEM_MODE);
        Id sweepRunId = TestDataFactory.applySweep(caller);
        Assert.areEqual('Closed Lost', current(records).get(records[2].Id).StageName);

        Id undoRunId = undo(caller, sweepRunId);

        Map<Id, Opportunity> after = current(records);
        Assert.areEqual('Prospecting', after.get(records[0].Id).StageName);
        Assert.areEqual('Prospecting', after.get(records[1].Id).StageName);
        Assert.areEqual('Qualification', after.get(records[2].Id).StageName);
        for (Opportunity record : after.values()) {
            Assert.isNull(record.Closed_Reason__c);
        }
        Sweep_Run__c run = reload(undoRunId);
        Assert.areEqual('UNDO', run.Kind__c);
        Assert.areEqual(sweepRunId, run.Undo_Of__c);
        Assert.areEqual('Completed', run.Status__c);
        Assert.areEqual(3, run.Restored__c);
        Assert.areEqual(0, run.Conflicts__c);
        Assert.areEqual(0, run.Failed__c);
        Assert.isNotNull(run.Started_At__c);
        Assert.isNotNull(run.Finished_At__c);
        Assert.isNotNull(run.Apex_Job_Id__c);
    }

    @IsTest
    static void undoSkipsRecordsEditedAfterSweep() {
        User caller = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(3, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);
        // A rep adds a note to one swept deal. It stays Closed Lost, so only the time shows the edit.
        TestDataFactory.waitForNextSecond();
        Id editedId = records[1].Id;
        Database.update(new Opportunity(Id = editedId, Description = 'Rep note'), AccessLevel.SYSTEM_MODE);

        Id undoRunId = undo(caller, sweepRunId);

        Map<Id, Opportunity> after = current(records);
        Assert.areEqual('Closed Lost', after.get(editedId).StageName);
        Assert.areEqual('Stale - auto-closed', after.get(editedId).Closed_Reason__c);
        Assert.areEqual('Prospecting', after.get(records[0].Id).StageName);
        Sweep_Run__c run = reload(undoRunId);
        Assert.areEqual(2, run.Restored__c);
        Assert.areEqual(1, run.Conflicts__c);
        Assert.areEqual(0, run.Failed__c);
        Sweep_Chunk__c chunk = [
            SELECT Records_JSON__c, Updated__c
            FROM Sweep_Chunk__c
            WHERE Sweep_Run__c = :undoRunId
            WITH SYSTEM_MODE
        ];
        Assert.areEqual(JSON.serialize(new List<Id>{ editedId }), chunk.Records_JSON__c);
        Assert.areEqual(2, chunk.Updated__c);
    }

    @IsTest
    static void anotherOperatorCanUndoTheSweep() {
        User sweeper = operator();
        User colleague = operator();
        List<Opportunity> records = TestDataFactory.staleOpportunities(1, colleague.Id);
        Database.update(
            new Account(Id = [SELECT AccountId FROM Opportunity WHERE Id = :records[0].Id WITH SYSTEM_MODE].AccountId, OwnerId = sweeper.Id),
            AccessLevel.SYSTEM_MODE
        );
        records[0].OwnerId = sweeper.Id;
        Database.update(records[0], AccessLevel.SYSTEM_MODE);
        Id sweepRunId = TestDataFactory.applySweep(sweeper);

        Id undoRunId = undo(colleague, sweepRunId);

        // The colleague may not see or edit the deal; the run must still be accepted and finish.
        Sweep_Run__c run = reload(undoRunId);
        Assert.areEqual('Completed', run.Status__c);
        Assert.areEqual(1, run.Restored__c + run.Conflicts__c + run.Failed__c);
    }

    @IsTest
    static void secondUndoOfTheSameRunIsRejected() {
        User caller = operator();
        TestDataFactory.staleOpportunities(1, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);
        undo(caller, sweepRunId);

        assertRefused(caller, sweepRunId, 'already');
    }

    @IsTest
    static void userWithoutTheCustomPermissionIsRejected() {
        User caller = operator();
        TestDataFactory.staleOpportunities(1, caller.Id);
        Id sweepRunId = TestDataFactory.applySweep(caller);

        assertRefused(TestDataFactory.createUser('Stale_Sweep_Viewer'), sweepRunId, 'Run_Stale_Sweep_Apply');
        assertRefused(TestDataFactory.createUser(null), sweepRunId, 'Run_Stale_Sweep_Apply');
    }

    @IsTest
    static void onlyTheLatestCompletedApplySweepCanBeUndone() {
        User caller = operator();
        TestDataFactory.staleOpportunities(1, caller.Id);
        Id olderId = TestDataFactory.applySweep(caller);
        Test.setCreatedDate(olderId, System.now().addDays(-1));
        TestDataFactory.staleOpportunities(1, caller.Id);
        Id latestId = TestDataFactory.applySweep(caller);
        // Newer runs that do not count: a dry run, and an apply run that failed.
        List<Sweep_Run__c> others = new List<Sweep_Run__c>{
            new Sweep_Run__c(Kind__c = 'SWEEP', Mode__c = 'DRY_RUN', Status__c = 'Completed'),
            new Sweep_Run__c(Kind__c = 'SWEEP', Mode__c = 'APPLY', Status__c = 'Failed')
        };
        Database.insert(others, AccessLevel.SYSTEM_MODE);

        assertRefused(caller, olderId, 'latest');
        assertRefused(caller, others[0].Id, 'latest');
        assertRefused(caller, others[1].Id, 'latest');
        assertRefused(caller, null, 'latest');
        Assert.isNotNull(undo(caller, latestId));
    }

    @IsTest
    static void undoIsRefusedWhenNothingWasApplied() {
        assertRefused(operator(), null, 'latest');
    }
}
