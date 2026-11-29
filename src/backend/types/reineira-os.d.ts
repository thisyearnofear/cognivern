// Ambient types for the optional @reineira-os/sdk package. The upstream SDK is
// delisted and is not installed; PrivaraPayrollService loads it lazily only
// when the feature is explicitly enabled, and unavailable payroll returns 503
// rather than a simulated transfer. These declarations keep the disabled
// integration typecheckable without making the delisted package a dependency.
// If a maintained upstream is ever restored, its own types take precedence.
declare module "@reineira-os/sdk" {
  export interface ReineiraEscrow {
    id: bigint | number;
    createTx?: { hash?: unknown };
    fund(
      amount: bigint,
      options: { autoApprove: boolean },
    ): Promise<{ tx?: { hash?: unknown } } | undefined>;
    redeem(): Promise<unknown>;
    exists(): Promise<boolean>;
    isFunded(): Promise<boolean>;
    isRedeemable(): Promise<boolean>;
  }

  export interface ReineiraEscrowBuilder {
    amount(amount: bigint): ReineiraEscrowBuilder;
    owner(address: string): ReineiraEscrowBuilder;
    create(): Promise<ReineiraEscrow>;
  }

  export interface ReineiraEscrowManager {
    build(): ReineiraEscrowBuilder;
    get(id: bigint): ReineiraEscrow;
  }

  export class ReineiraSDK {
    static create(config: {
      privateKey: string;
      rpcUrl?: string;
      network?: string;
    }): Promise<ReineiraSDK>;
    initialize?(): Promise<void>;
    escrow: ReineiraEscrowManager;
  }
}
