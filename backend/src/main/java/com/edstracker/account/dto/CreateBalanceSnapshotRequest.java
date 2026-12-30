package com.edstracker.account.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.edstracker.account.BalanceSnapshotSource;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

public record CreateBalanceSnapshotRequest(
		@NotNull(message = "must not be null")
		@Digits(integer = 17, fraction = 2, message = "must have at most 17 integer digits and 2 decimal places")
		BigDecimal balance,

		@NotNull(message = "must not be null")
		LocalDate asOfDate,

		@Nullable BalanceSnapshotSource source
) {
}
