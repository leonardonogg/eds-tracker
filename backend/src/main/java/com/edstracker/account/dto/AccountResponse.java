package com.edstracker.account.dto;

import java.time.Instant;

import com.edstracker.account.Account;
import com.edstracker.account.AccountType;

public record AccountResponse(
		Long id,
		String name,
		String institution,
		AccountType type,
		Instant createdAt,
		Instant updatedAt
) {

	public static AccountResponse from(Account account) {
		return new AccountResponse(
				account.getId(),
				account.getName(),
				account.getInstitution(),
				account.getType(),
				account.getCreatedAt(),
				account.getUpdatedAt()
		);
	}

}
