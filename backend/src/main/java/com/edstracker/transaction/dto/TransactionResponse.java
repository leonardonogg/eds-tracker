package com.edstracker.transaction.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.edstracker.account.Account;
import com.edstracker.account.AccountType;
import com.edstracker.category.Category;
import com.edstracker.transaction.Transaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;

public record TransactionResponse(
		Long id,
		Long accountId,
		String accountName,
		String accountInstitution,
		AccountType accountType,
		Long categoryId,
		String categoryName,
		LocalDate transactionDate,
		String description,
		BigDecimal amount,
		TransactionType type,
		TransactionDirection direction,
		String externalId,
		Instant createdAt,
		Instant updatedAt
) {

	public static TransactionResponse from(Transaction transaction) {
		Account account = transaction.getAccount();
		Category category = transaction.getCategory();
		return new TransactionResponse(
				transaction.getId(),
				account.getId(),
				account.getName(),
				account.getInstitution(),
				account.getType(),
				category != null ? category.getId() : null,
				category != null ? category.getName() : null,
				transaction.getTransactionDate(),
				transaction.getDescription(),
				transaction.getAmount(),
				transaction.getType(),
				transaction.getDirection(),
				transaction.getExternalId(),
				transaction.getCreatedAt(),
				transaction.getUpdatedAt()
		);
	}

}
