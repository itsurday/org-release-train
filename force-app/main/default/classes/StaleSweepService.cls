/** Starts stale-pipeline sweeps after checking the feature flag and the caller's permissions. */
// with sharing: the entry point acts only within the caller's record access.
public with sharing class StaleSweepService {
    private static final Integer BATCH_SIZE = 200;

    @TestVisible
    private static FlagProvider flags = new FlagProvider();

    /**
     * The kill switch, for callers that skip quietly instead of being refused.
     *
     * @return true when the Stale_Sweeper flag is deployed and enabled
     */
    public static Boolean isEnabled() {
        return isOn(flags.staleSweeper());
    }

    /**
     * Records a sweep run and starts the batch job for it.
     *
     * @param requestedMode DRY_RUN (count only) or APPLY (close the stale opportunities)
     * @return the Id of the new Sweep_Run__c
     * @throws SweepNotAllowedException when the flag or the caller's permissions forbid the run
     */
    public static Id start(String requestedMode) {
        Feature_Flag__mdt flag = flags.staleSweeper();
        check(flag, requestedMode);

        Integer staleDays = flag.Stale_Days__c.intValue();
        Sweep_Run__c run = new Sweep_Run__c(
            Kind__c = 'SWEEP',
            Mode__c = requestedMode,
            Status__c = 'Queued',
            Threshold_Days__c = staleDays
        );
        Database.insert(run, AccessLevel.USER_MODE);

        Database.executeBatch(
            new StaleSweepBatch(run.Id, requestedMode, Date.today().addDays(-staleDays), flag.Max_Records__c.intValue()),
            BATCH_SIZE
        );
        return run.Id;
    }

    private static void check(Feature_Flag__mdt flag, String mode) {
        if (!isOn(flag)) {
            refuse('The Stale_Sweeper feature flag is disabled or missing.');
        }
        if (mode != 'DRY_RUN' && mode != 'APPLY') {
            refuse('The mode must be DRY_RUN or APPLY.');
        }
        // A threshold of 0 would close every overdue deal, so a bad flag stops the run.
        if (flag.Stale_Days__c == null || flag.Stale_Days__c < 1) {
            refuse('The flag field Stale_Days__c must be 1 or more.');
        }
        if (flag.Max_Records__c == null || flag.Max_Records__c < 1) {
            refuse('The flag field Max_Records__c must be 1 or more.');
        }
        if (mode == 'APPLY') {
            if (flag.Mode__c != 'APPLY') {
                refuse('APPLY is not allowed: the feature flag mode is ' + flag.Mode__c + '.');
            }
            if (!FeatureManagement.checkPermission('Run_Stale_Sweep_Apply')) {
                refuse('APPLY is not allowed: you do not have the custom permission Run_Stale_Sweep_Apply.');
            }
        }
        if (!Schema.SObjectType.Sweep_Run__c.isCreateable()) {
            refuse('A sweep is not allowed: you need the Stale_Sweep_Operator permission set.');
        }
    }

    private static Boolean isOn(Feature_Flag__mdt flag) {
        return flag != null && flag.Enabled__c;
    }

    private static void refuse(String reason) {
        throw new SweepNotAllowedException(reason);
    }
}
