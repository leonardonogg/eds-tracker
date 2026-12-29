package com.edstracker.transaction;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import com.edstracker.transaction.dto.TransactionFilter;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

public final class TransactionSpecifications {

	private TransactionSpecifications() {
	}

	public static Specification<Transaction> withFilter(TransactionFilter filter) {
		return (root, query, cb) -> {
			List<Predicate> predicates = new ArrayList<>();

			if (filter.accountId() != null) {
				predicates.add(cb.equal(root.get("account").get("id"), filter.accountId()));
			}
			if (filter.accountIds() != null && !filter.accountIds().isEmpty()) {
				predicates.add(root.get("account").get("id").in(filter.accountIds()));
			}
			if (filter.categoryId() != null) {
				predicates.add(cb.equal(root.get("category").get("id"), filter.categoryId()));
			}
			if (Boolean.TRUE.equals(filter.uncategorized())) {
				predicates.add(cb.isNull(root.get("category")));
			}
			else if (Boolean.FALSE.equals(filter.uncategorized())) {
				predicates.add(cb.isNotNull(root.get("category")));
			}
			if (filter.type() != null) {
				predicates.add(cb.equal(root.get("type"), filter.type()));
			}
			if (filter.direction() != null) {
				predicates.add(cb.equal(root.get("direction"), filter.direction()));
			}
			if (filter.startDate() != null) {
				predicates.add(cb.greaterThanOrEqualTo(root.get("transactionDate"), filter.startDate()));
			}
			if (filter.endDate() != null) {
				predicates.add(cb.lessThanOrEqualTo(root.get("transactionDate"), filter.endDate()));
			}
			if (filter.search() != null && !filter.search().isBlank()) {
				String normalized = filter.search().trim().toLowerCase(Locale.ROOT);
				String escaped = escapeLikePattern(normalized);
				predicates.add(cb.like(cb.lower(root.get("description")), "%" + escaped + "%", '\\'));
			}

			return cb.and(predicates.toArray(Predicate[]::new));
		};
	}

	private static String escapeLikePattern(String value) {
		return value
				.replace("\\", "\\\\")
				.replace("%", "\\%")
				.replace("_", "\\_");
	}

}
