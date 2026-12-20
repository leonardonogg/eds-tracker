package com.edstracker.account.dto;

import java.math.BigDecimal;

import org.jspecify.annotations.Nullable;

public record AccountBalanceResponse(
		Long accountId,
		@Nullable BalanceSnapshotResponse latestSnapshot,
		@Nullable BigDecimal trackedTotalUpToSnapshot,
		@Nullable BigDecimal untrackedDifference,
		@Nullable BigDecimal trackedDeltaAfterSnapshot,
		BigDecimal estimatedCurrentBalance
) {
}
