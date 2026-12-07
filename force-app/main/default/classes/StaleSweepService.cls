// with sharing: the entry point acts only within the caller's record access.
public with sharing class StaleSweepService {
    @TestVisible
    private static FlagProvider flags = new FlagProvider();

    public static Id start(String requestedMode) {
        return null;
    }
}
