package com.edstracker.importer.dto;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Objects;

public record ParsedBalanceSnapshot(
		LocalDate asOfDate,
		BigDecimal balance
) {

	public ParsedBalanceSnapshot {
		Objects.requireNonNull(asOfDate, "asOfDate must not be null");
		Objects.requireNonNull(balance, "balance must not be null");
		balance = balance.setScale(2, RoundingMode.UNNECESSARY);
	}

}
