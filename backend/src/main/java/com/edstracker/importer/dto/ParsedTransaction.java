package com.edstracker.importer.dto;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Objects;

import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.jspecify.annotations.Nullable;

public record ParsedTransaction(
		LocalDate transactionDate,
		String description,
		BigDecimal amount,
		BigDecimal rawSignedAmount,
		TransactionType type,
		TransactionDirection direction,
		@Nullable String externalId
) {

	public ParsedTransaction {
		Objects.requireNonNull(transactionDate, "transactionDate must not be null");
		Objects.requireNonNull(description, "description must not be null");
		Objects.requireNonNull(amount, "amount must not be null");
		Objects.requireNonNull(rawSignedAmount, "rawSignedAmount must not be null");
		Objects.requireNonNull(type, "type must not be null");
		Objects.requireNonNull(direction, "direction must not be null");
		amount = amount.setScale(2, RoundingMode.UNNECESSARY);
		rawSignedAmount = rawSignedAmount.setScale(2, RoundingMode.UNNECESSARY);
		if (amount.signum() <= 0) {
			throw new IllegalArgumentException("amount must be positive");
		}
		if (rawSignedAmount.signum() == 0) {
			throw new IllegalArgumentException("rawSignedAmount must not be zero");
		}
	}

}
