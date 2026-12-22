package com.edstracker.transaction;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Optional;
import java.util.Set;

import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransactionRepository extends JpaRepository<Transaction, Long>,
		JpaSpecificationExecutor<Transaction>,
		TransactionRepositoryCustom {

	boolean existsByAccountId(Long accountId);

	@Override
	@EntityGraph(attributePaths = { "account", "category" })
	Page<Transaction> findAll(@Nullable Specification<Transaction> spec, Pageable pageable);

	@EntityGraph(attributePaths = { "account", "category" })
	Optional<Transaction> findWithDetailsById(Long id);

	@Query("""
			SELECT t.fingerprint
			FROM Transaction t
			WHERE t.account.id = :accountId
			  AND t.fingerprint IN :fingerprints
			""")
	Set<String> findExistingFingerprints(
			@Param("accountId") Long accountId,
			@Param("fingerprints") Collection<String> fingerprints
	);

	@Query("""
			SELECT SUM(
				CASE WHEN t.direction = com.edstracker.transaction.TransactionDirection.INFLOW
					THEN t.amount
					ELSE -t.amount
				END
			)
			FROM Transaction t
			WHERE t.account.id = :accountId
			""")
	@Nullable
	BigDecimal sumSignedAmountByAccountId(@Param("accountId") Long accountId);

	@Query("""
			SELECT SUM(
				CASE WHEN t.direction = com.edstracker.transaction.TransactionDirection.INFLOW
					THEN t.amount
					ELSE -t.amount
				END
			)
			FROM Transaction t
			WHERE t.account.id = :accountId
			  AND t.transactionDate <= :asOfDate
			""")
	@Nullable
	BigDecimal sumSignedAmountByAccountIdOnOrBefore(
			@Param("accountId") Long accountId,
			@Param("asOfDate") LocalDate asOfDate
	);

	@Query("""
			SELECT SUM(
				CASE WHEN t.direction = com.edstracker.transaction.TransactionDirection.INFLOW
					THEN t.amount
					ELSE -t.amount
				END
			)
			FROM Transaction t
			WHERE t.account.id = :accountId
			  AND t.transactionDate > :asOfDate
			""")
	@Nullable
	BigDecimal sumSignedAmountByAccountIdAfter(
			@Param("accountId") Long accountId,
			@Param("asOfDate") LocalDate asOfDate
	);

}
