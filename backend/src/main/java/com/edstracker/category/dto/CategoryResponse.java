package com.edstracker.category.dto;

import java.time.Instant;

import com.edstracker.category.Category;

public record CategoryResponse(
		Long id,
		String name,
		Instant createdAt,
		Instant updatedAt
) {

	public static CategoryResponse from(Category category) {
		return new CategoryResponse(
				category.getId(),
				category.getName(),
				category.getCreatedAt(),
				category.getUpdatedAt()
		);
	}

}
