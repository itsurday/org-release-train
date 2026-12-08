@IsTest
// with sharing: fires the scheduler as specific users.
private with sharing class StaleSweepSchedulerTest {
    private class FakeFlags extends FlagProvider {
        private final Feature_Flag__mdt record;

        private FakeFlags(Feature_Flag__mdt record) {
            this.record = record;
        }

        public override Feature_Flag__mdt staleSweeper() {
            return record;
        }
    }

    /** Fires the scheduler as the caller. The batch it starts runs before this returns. */
    private static void fire(User caller, Feature_Flag__mdt flag) {
        StaleSweepService.flags = new FakeFlags(flag);
        System.runAs(caller) {
            Test.startTest();
            new StaleSweepScheduler().execute(null);
            Test.stopTest();
        }
    }

    private static List<Sweep_Run__c> runs() {
        return [SELECT Mode__c, Status__c, Candidates__c, Updated__c FROM Sweep_Run__c WITH SYSTEM_MODE];
    }

    @IsTest
    static void createsOneDryRun() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        TestDataFactory.staleOpportunities(3, operator.Id);

        fire(operator, TestDataFactory.flag(true, 'DRY_RUN'));

        List<Sweep_Run__c> created = runs();
        Assert.areEqual(1, created.size());
        Assert.areEqual('DRY_RUN', created[0].Mode__c);
        Assert.areEqual('Completed', created[0].Status__c);
        Assert.areEqual(3, created[0].Candidates__c);
    }

    @IsTest
    static void staysADryRunWhenTheFlagSaysApply() {
        User operator = TestDataFactory.createUser('Stale_Sweep_Operator');
        TestDataFactory.staleOpportunities(3, operator.Id);

        fire(operator, TestDataFactory.flag(true, 'APPLY'));

        List<Sweep_Run__c> created = runs();
        Assert.areEqual(1, created.size());
        Assert.areEqual('DRY_RUN', created[0].Mode__c);
        Assert.areEqual(0, created[0].Updated__c);
        Assert.areEqual(3, [SELECT COUNT() FROM Opportunity WHERE IsClosed = FALSE WITH SYSTEM_MODE]);
    }

    @IsTest
    static void skipsWhenTheFlagIsDisabled() {
        fire(TestDataFactory.createUser('Stale_Sweep_Operator'), TestDataFactory.flag(false, 'APPLY'));
        Assert.areEqual(0, runs().size());
    }

    @IsTest
    static void skipsWhenTheFlagIsMissing() {
        fire(TestDataFactory.createUser('Stale_Sweep_Operator'), null);
        Assert.areEqual(0, runs().size());
    }

    /** Only the kill switch is quiet. Any other refusal fails the job, where someone can see it. */
    @IsTest
    static void aRefusalOtherThanTheKillSwitchIsNotSwallowed() {
        User viewer = TestDataFactory.createUser('Stale_Sweep_Viewer');
        String message;
        try {
            fire(viewer, TestDataFactory.flag(true, 'DRY_RUN'));
        } catch (SweepNotAllowedException refused) {
            message = refused.getMessage();
        }
        Assert.isNotNull(message, 'The refusal should reach the platform');
        Assert.isTrue(message.contains('Stale_Sweep_Operator'), message);
    }
}
