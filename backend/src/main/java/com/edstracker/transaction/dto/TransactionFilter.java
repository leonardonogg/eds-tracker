package com.edstracker.transaction.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;

public record TransactionFilter(
		Long accountId,
		List<Long> accountIds,
		Long categoryId,
		Boolean uncategorized,
		TransactionType type,
		TransactionDirection direction,
		LocalDate startDate,
		LocalDate endDate,
		String search
) {

	public TransactionFilter {
		if (accountIds != null) {
			List<Long> normalized = accountIds.stream()
					.filter(Objects::nonNull)
					.distinct()
					.toList();
			accountIds = normalized.isEmpty() ? null : normalized;
		}
	}

}
