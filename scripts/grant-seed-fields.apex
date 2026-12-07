// Gives the System Administrator profile read and edit access to the three seed fields.
// Safe to run again: existing grants are skipped.
PermissionSet admin = [SELECT Id FROM PermissionSet WHERE Profile.Name = 'System Administrator'];
Set<String> granted = new Set<String>();
for (FieldPermissions existing : [SELECT Field FROM FieldPermissions WHERE ParentId = :admin.Id]) {
    granted.add(existing.Field);
}
List<FieldPermissions> missing = new List<FieldPermissions>();
for (String field : new List<String>{
    'Account.Seed_Key__c', 'Opportunity.Seed_Key__c', 'Opportunity.Last_Customer_Touch__c'
}) {
    if (!granted.contains(field)) {
        missing.add(new FieldPermissions(
            ParentId = admin.Id,
            SobjectType = field.substringBefore('.'),
            Field = field,
            PermissionsRead = true,
            PermissionsEdit = true
        ));
    }
}
insert missing;
