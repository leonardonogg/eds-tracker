package com.edstracker.account.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.edstracker.account.AccountBalanceSnapshot;
import com.edstracker.account.BalanceSnapshotSource;

public record BalanceSnapshotResponse(
		Long id,
		Long accountId,
		BigDecimal balance,
		LocalDate asOfDate,
		BalanceSnapshotSource source,
		Instant createdAt,
		Instant updatedAt
) {

	public static BalanceSnapshotResponse from(AccountBalanceSnapshot snapshot) {
		return new BalanceSnapshotResponse(
				snapshot.getId(),
				snapshot.getAccount().getId(),
				snapshot.getBalance(),
				snapshot.getAsOfDate(),
				snapshot.getSource(),
				snapshot.getCreatedAt(),
				snapshot.getUpdatedAt()
		);
	}

}
