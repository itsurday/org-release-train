/** Reads the sweeper's feature flag. Tests replace it, because tests cannot insert custom metadata. */
// inherited sharing: reads only custom metadata, which has no record sharing.
public inherited sharing virtual class FlagProvider {
    /**
     * @return the Stale_Sweeper flag record, or null when it is not deployed
     */
    public virtual Feature_Flag__mdt staleSweeper() {
        return Feature_Flag__mdt.getInstance('Stale_Sweeper');
    }
}
