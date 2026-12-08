/** Synthetic records and users for the sweeper tests. Data setup runs in system mode. */
// inherited sharing: used only by tests, which choose the running user.
@IsTest
public inherited sharing class TestDataFactory {
    public static final Integer STALE_DAYS = 90;

    /** @return a new Standard User with the given permission set, or none when the name is null */
    public static User createUser(String permissionSetName) {
        String unique = 'sweep' + Math.abs(Crypto.getRandomLong()) + '@example.com';
        User person = new User(
            Username = unique,
            Email = unique,
            LastName = 'Tester',
            Alias = 'sweeper',
            ProfileId = [SELECT Id FROM Profile WHERE Name = 'Standard User' WITH SYSTEM_MODE].Id,
            TimeZoneSidKey = 'America/Chicago',
            LocaleSidKey = 'en_US',
            EmailEncodingKey = 'UTF-8',
            LanguageLocaleKey = 'en_US'
        );
        // Users and assignments are setup objects; runAs avoids a mixed DML error.
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Database.insert(person, AccessLevel.SYSTEM_MODE);
            if (permissionSetName != null) {
                PermissionSet permissions = [
                    SELECT Id
                    FROM PermissionSet
                    WHERE Name = :permissionSetName
                    WITH SYSTEM_MODE
                ];
                Database.insert(
                    new PermissionSetAssignment(AssigneeId = person.Id, PermissionSetId = permissions.Id),
                    AccessLevel.SYSTEM_MODE
                );
            }
        }
        return person;
    }

    /** @return inserted open opportunities that match the stale rule, 100 per account */
    public static List<Opportunity> staleOpportunities(Integer count, Id ownerId) {
        return opportunities(
            count,
            ownerId,
            'Prospecting',
            Date.today().addDays(-1),
            Date.today().addDays(-STALE_DAYS - 1)
        );
    }

    /** @return inserted opportunities with the given stage and dates, 100 per account */
    public static List<Opportunity> opportunities(
        Integer count,
        Id ownerId,
        String stage,
        Date closeDate,
        Date lastTouch
    ) {
        List<Account> accounts = new List<Account>();
        for (Integer i = 0; i <= (count - 1) / 100; i++) {
            accounts.add(new Account(Name = 'Maple Street Bakery ' + i, OwnerId = ownerId));
        }
        Database.insert(accounts, AccessLevel.SYSTEM_MODE);
        List<Opportunity> records = new List<Opportunity>();
        for (Integer i = 0; i < count; i++) {
            records.add(
                new Opportunity(
                    Name = 'Deal ' + i,
                    AccountId = accounts[i / 100].Id,
                    OwnerId = ownerId,
                    StageName = stage,
                    CloseDate = closeDate,
                    Last_Customer_Touch__c = lastTouch,
                    Amount = 100
                )
            );
        }
        Database.insert(records, AccessLevel.SYSTEM_MODE);
        return records;
    }

    /** Stands in for the platform's context when a test drives a batch by hand. */
    public class FakeContext implements Database.BatchableContext {
        public Id getJobId() {
            return null;
        }

        public Id getChildJobId() {
            return null;
        }
    }

    /**
     * Runs an APPLY sweep as the caller, one chunk of 200 at a time. Driven by hand, so a test can
     * still start one asynchronous job of its own.
     *
     * @return the Id of the completed Sweep_Run__c
     */
    public static Id applySweep(User caller) {
        Sweep_Run__c run = new Sweep_Run__c(Kind__c = 'SWEEP', Mode__c = 'APPLY', Status__c = 'Queued');
        System.runAs(caller) {
            Database.insert(run, AccessLevel.USER_MODE);
            StaleSweepBatch batch = new StaleSweepBatch(run.Id, 'APPLY', Date.today().addDays(-STALE_DAYS), 25000);
            List<Opportunity> chunk = new List<Opportunity>();
            Database.QueryLocatorIterator iterator = batch.start(new FakeContext()).iterator();
            while (iterator.hasNext()) {
                chunk.add((Opportunity) iterator.next());
                if (chunk.size() == 200 || !iterator.hasNext()) {
                    batch.execute(new FakeContext(), chunk);
                    chunk = new List<Opportunity>();
                }
            }
            batch.finish(new FakeContext());
        }
        return run.Id;
    }

    /**
     * LastModifiedDate is kept to the second. A test that edits a record after a sweep waits here
     * first, so that the edit gets a later time.
     */
    public static void waitForNextSecond() {
        Long second = System.now().getTime() / 1000;
        while (System.now().getTime() / 1000 == second) {
            continue;
        }
    }

    /** @return an in-memory flag record */
    public static Feature_Flag__mdt flag(Boolean enabled, String mode) {
        return new Feature_Flag__mdt(
            Enabled__c = enabled,
            Mode__c = mode,
            Stale_Days__c = STALE_DAYS,
            Max_Records__c = 25000
        );
    }
}
