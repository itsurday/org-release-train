/**
 * Post-deploy checks, run on their own with `sf apex run test --class-names SmokeTests`. Unlike the
 * unit tests they read the deployed flag record, so a bad flag value in a release shows up here.
 */
@IsTest
private with sharing class SmokeTests {
    @IsTest
    static void staleSweeperFlagExistsAndIsEnabled() {
        Feature_Flag__mdt flag = new FlagProvider().staleSweeper();
        Assert.isNotNull(flag, 'The Stale_Sweeper flag record is not deployed');
        Assert.isTrue(flag.Enabled__c, 'Stale_Sweeper.Enabled__c is not true');
    }

    @IsTest
    static void sweepQueryBuildsForTheDeployedThreshold() {
        Feature_Flag__mdt flag = new FlagProvider().staleSweeper();
        System.runAs(TestDataFactory.createUser('Stale_Sweep_Operator')) {
            Date cutoff = Date.today().addDays(-flag.Stale_Days__c.intValue());
            Assert.isNotNull(StaleSweepBatch.candidates(cutoff, flag.Max_Records__c.intValue()));
        }
    }

    @IsTest
    static void bothSweepObjectsAreAccessibleToAnOperator() {
        System.runAs(TestDataFactory.createUser('Stale_Sweep_Operator')) {
            Assert.isTrue(Schema.SObjectType.Sweep_Run__c.isAccessible(), 'Sweep_Run__c is not accessible');
            Assert.isTrue(Schema.SObjectType.Sweep_Chunk__c.isAccessible(), 'Sweep_Chunk__c is not accessible');
        }
    }
}
