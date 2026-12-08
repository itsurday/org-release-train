// Aborts the weekly dry-run sweep job. Safe to run when there is no job.
for (CronTrigger job : [SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = 'Stale sweep weekly dry run']) {
    System.abortJob(job.Id);
}
