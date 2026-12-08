/**
 * The weekly sweep: it reports how many opportunities are stale and never closes one.
 *
 * It always asks for DRY_RUN, even while the feature flag says APPLY. The flag only permits APPLY;
 * the decision to close deals belongs to a person who has looked at the count and runs the sweep. A
 * job that applied on a timer would close revenue records unreviewed, for example after a bad
 * threshold reached the org.
 *
 * With the flag disabled or missing the job does nothing and records no run, because the flag is the
 * kill switch and turning it off is not an error. Every other refusal is left to throw, so that the
 * job shows as failed in Apex Jobs.
 */
// with sharing: the count covers what the user who scheduled the job can see.
public with sharing class StaleSweepScheduler implements Schedulable {
    /**
     * @param context the scheduled job's context, not used
     * @throws SweepNotAllowedException when an enabled flag is invalid or the user may not sweep
     */
    public void execute(SchedulableContext context) {
        if (!StaleSweepService.isEnabled()) {
            System.debug(LoggingLevel.WARN, 'Weekly dry run skipped: the Stale_Sweeper flag is disabled or missing.');
            return;
        }
        StaleSweepService.start('DRY_RUN');
    }
}
