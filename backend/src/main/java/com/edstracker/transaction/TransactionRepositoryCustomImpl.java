package com.edstracker.transaction;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

import com.edstracker.transaction.dto.TransactionFilter;
import com.edstracker.transaction.dto.TransactionSummaryResponse;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.jspecify.annotations.Nullable;

public class TransactionRepositoryCustomImpl implements TransactionRepositoryCustom {

	private static final BigDecimal ZERO = new BigDecimal("0.00");

	private final EntityManager entityManager;

	public TransactionRepositoryCustomImpl(EntityManager entityManager) {
		this.entityManager = entityManager;
	}

	@Override
	public TransactionSummaryResponse summarize(TransactionFilter filter) {
		CriteriaBuilder cb = entityManager.getCriteriaBuilder();
		CriteriaQuery<Tuple> query = cb.createTupleQuery();
		Root<Transaction> root = query.from(Transaction.class);

		Path<TransactionType> typePath = root.get("type");
		Path<BigDecimal> amountPath = root.get("amount");

		query.select(cb.tuple(typePath, cb.sum(amountPath), cb.count(root.get("id"))));

		Predicate predicate = TransactionSpecifications.withFilter(filter).toPredicate(root, query, cb);
		if (predicate != null) {
			query.where(predicate);
		}
		query.groupBy(typePath);

		List<Tuple> rows = entityManager.createQuery(query).getResultList();

		BigDecimal totalIncome = ZERO;
		BigDecimal totalExpenses = ZERO;
		BigDecimal totalRefunds = ZERO;
		long transactionCount = 0L;

		for (Tuple row : rows) {
			TransactionType type = row.get(0, TransactionType.class);
			BigDecimal sum = scaleMonetary(row.get(1, BigDecimal.class));
			Long count = row.get(2, Long.class);
			transactionCount += count != null ? count : 0L;

			if (type == null) {
				continue;
			}
			switch (type) {
				case INCOME -> totalIncome = scaleMonetary(totalIncome.add(sum));
				case EXPENSE -> totalExpenses = scaleMonetary(totalExpenses.add(sum));
				case REFUND -> totalRefunds = scaleMonetary(totalRefunds.add(sum));
				case TRANSFER, SAVING -> {
					// Excluded from monetary totals; still included in transactionCount.
				}
			}
		}

		BigDecimal netSpending = scaleMonetary(totalExpenses.subtract(totalRefunds));
		BigDecimal netCashFlow = scaleMonetary(totalIncome.subtract(netSpending));

		return new TransactionSummaryResponse(
				totalIncome,
				totalExpenses,
				totalRefunds,
				netSpending,
				netCashFlow,
				transactionCount
		);
	}

	private BigDecimal scaleMonetary(@Nullable BigDecimal value) {
		if (value == null || value.signum() == 0) {
			return ZERO;
		}
		return value.setScale(2, RoundingMode.UNNECESSARY);
	}

}
