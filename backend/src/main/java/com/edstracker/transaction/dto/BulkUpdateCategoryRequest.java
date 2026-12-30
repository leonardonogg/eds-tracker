package com.edstracker.transaction.dto;

import java.util.List;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record BulkUpdateCategoryRequest(
		@NotEmpty(message = "must not be empty")
		@Size(max = 100, message = "must contain at most 100 transaction IDs")
		List<@NotNull(message = "must not be null") @Positive(message = "must be positive") Long> ids,

		Long categoryId
) {
}
