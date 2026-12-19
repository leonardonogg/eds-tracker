package com.edstracker.transaction.dto;

import java.time.LocalDate;

import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;

public record TransactionFilter(
		Long accountId,
		Long categoryId,
		Boolean uncategorized,
		TransactionType type,
		TransactionDirection direction,
		LocalDate startDate,
		LocalDate endDate,
		String search
) {
}
