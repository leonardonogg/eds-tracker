package com.edstracker.transaction.dto;

import java.math.BigDecimal;

public record TransactionSummaryResponse(
		BigDecimal totalIncome,
		BigDecimal totalExpenses,
		BigDecimal totalRefunds,
		BigDecimal netSpending,
		BigDecimal netCashFlow,
		long transactionCount
) {
}
