package com.edstracker.transaction.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record TransactionRequest(
		@NotNull(message = "must not be null")
		Long accountId,

		Long categoryId,

		@NotNull(message = "must not be null")
		LocalDate transactionDate,

		@NotBlank(message = "must not be blank")
		@Size(max = 500, message = "must be at most 500 characters")
		String description,

		@NotNull(message = "must not be null")
		@DecimalMin(value = "0.01", message = "must be greater than 0")
		@Digits(integer = 17, fraction = 2, message = "must have at most 17 integer digits and 2 decimal places")
		BigDecimal amount,

		@NotNull(message = "must not be null")
		TransactionType type,

		@NotNull(message = "must not be null")
		TransactionDirection direction
) {

	public TransactionRequest {
		description = description != null ? description.trim() : null;
	}

}
