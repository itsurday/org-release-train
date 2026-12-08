// Schedules the weekly dry-run sweep: Mondays at 06:00 in the running user's time zone.
// Safe to run again: the job of the same name is aborted first.
String name = 'Stale sweep weekly dry run';
for (CronTrigger job : [SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = :name]) {
    System.abortJob(job.Id);
}
System.schedule(name, '0 0 6 ? * MON', new StaleSweepScheduler());
