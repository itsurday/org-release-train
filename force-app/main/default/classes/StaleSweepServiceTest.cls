@IsTest
private with sharing class StaleSweepServiceTest {
    private class FakeFlags extends FlagProvider {
        private final Feature_Flag__mdt record;

        private FakeFlags(Feature_Flag__mdt record) {
            this.record = record;
        }

        public override Feature_Flag__mdt staleSweeper() {
            return record;
        }
    }

    /** Asks for a sweep as the user and checks that it is refused and leaves no run behind. */
    private static void assertRefused(User caller, Feature_Flag__mdt flag, String mode, String expectedText) {
        StaleSweepService.flags = new FakeFlags(flag);
        String message;
        System.runAs(caller) {
            try {
                StaleSweepService.start(mode);
            } catch (SweepNotAllowedException refused) {
                message = refused.getMessage();
            }
        }
        Assert.isNotNull(message, 'The request should have been refused');
        Assert.isTrue(message.contains(expectedText), message);
        Assert.areEqual(0, [SELECT COUNT() FROM Sweep_Run__c WITH SYSTEM_MODE]);
    }

    @IsTest
    static void disabledOrMissingFlagIsRefused() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        assertRefused(operator, TestDataFactory.flag(false, 'APPLY'), 'DRY_RUN', 'disabled');
        assertRefused(operator, null, 'DRY_RUN', 'disabled');
    }

    @IsTest
    static void unknownModeIsRefused() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        assertRefused(operator, TestDataFactory.flag(true, 'APPLY'), 'DELETE', 'DRY_RUN or APPLY');
        assertRefused(operator, TestDataFactory.flag(true, 'APPLY'), null, 'DRY_RUN or APPLY');
    }

    @IsTest
    static void thresholdOrCapBelowOneIsRefused() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        Feature_Flag__mdt noThreshold = TestDataFactory.flag(true, 'APPLY');
        noThreshold.Stale_Days__c = 0;
        assertRefused(operator, noThreshold, 'APPLY', 'Stale_Days__c');
        Feature_Flag__mdt noCap = TestDataFactory.flag(true, 'APPLY');
        noCap.Max_Records__c = null;
        assertRefused(operator, noCap, 'APPLY', 'Max_Records__c');
    }

    @IsTest
    static void applyIsRefusedWhileTheFlagSaysDryRun() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        assertRefused(operator, TestDataFactory.flag(true, 'DRY_RUN'), 'APPLY', 'not allowed');
    }

    @IsTest
    static void applyIsRefusedWithoutTheCustomPermission() {
        User viewer = TestDataFactory.createUser('Stale_Sweep_Viewer');
        assertRefused(viewer, TestDataFactory.flag(true, 'APPLY'), 'APPLY', 'Run_Stale_Sweep_Apply');
    }

    @IsTest
    static void dryRunIsRefusedForAViewer() {
        User viewer = TestDataFactory.createUser('Stale_Sweep_Viewer');
        assertRefused(viewer, TestDataFactory.flag(true, 'DRY_RUN'), 'DRY_RUN', 'Stale_Sweep_Operator');
    }

    @IsTest
    static void dryRunIsRefusedForAUserWithNeitherSet() {
        User other = TestDataFactory.createUser(null);
        assertRefused(other, TestDataFactory.flag(true, 'DRY_RUN'), 'DRY_RUN', 'Stale_Sweep_Operator');
    }

    @IsTest
    static void operatorAppliesAndTheRunRecordsTheResult() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        TestDataFactory.staleOpportunities(3, operator.Id);
        StaleSweepService.flags = new FakeFlags(TestDataFactory.flag(true, 'APPLY'));

        Id runId;
        System.runAs(operator) {
            Test.startTest();
            runId = StaleSweepService.start('APPLY');
            Test.stopTest();
        }

        Sweep_Run__c run = [
            SELECT
                Kind__c,
                Mode__c,
                Status__c,
                Threshold_Days__c,
                Candidates__c,
                Candidate_Amount__c,
                Updated__c,
                Failed__c,
                Started_At__c,
                Finished_At__c,
                Apex_Job_Id__c
            FROM Sweep_Run__c
            WHERE Id = :runId
            WITH SYSTEM_MODE
        ];
        Assert.areEqual('SWEEP', run.Kind__c);
        Assert.areEqual('APPLY', run.Mode__c);
        Assert.areEqual('Completed', run.Status__c);
        Assert.areEqual(90, run.Threshold_Days__c);
        Assert.areEqual(3, run.Candidates__c);
        Assert.areEqual(300, run.Candidate_Amount__c);
        Assert.areEqual(3, run.Updated__c);
        Assert.areEqual(0, run.Failed__c);
        Assert.isNotNull(run.Started_At__c);
        Assert.isNotNull(run.Finished_At__c);
        Assert.isNotNull(run.Apex_Job_Id__c);
    }

    @IsTest
    static void deployedFlagRecordIsUsable() {
        Feature_Flag__mdt deployed = new FlagProvider().staleSweeper();
        Assert.isNotNull(deployed);
        Assert.isTrue(deployed.Stale_Days__c >= 1);
        Assert.isTrue(deployed.Max_Records__c >= 1);
    }
}
