package com.edstracker.account.dto;

import com.edstracker.account.AccountType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AccountRequest(
		@NotBlank(message = "must not be blank")
		@Size(max = 100, message = "must be at most 100 characters")
		String name,

		@Size(max = 50, message = "must be at most 50 characters")
		String institution,

		@NotNull(message = "must not be null")
		AccountType type
) {

	public AccountRequest {
		name = name != null ? name.trim() : null;
		if (institution != null) {
			String trimmed = institution.trim();
			institution = trimmed.isEmpty() ? null : trimmed;
		}
	}

}
