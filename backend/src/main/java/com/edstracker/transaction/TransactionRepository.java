package com.edstracker.transaction;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Optional;
import java.util.Set;

import com.edstracker.category.Category;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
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

	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("""
			UPDATE Transaction t
			SET t.category = :category,
			    t.updatedAt = CURRENT_TIMESTAMP
			WHERE t.id IN :ids
			""")
	int updateCategoryByIdIn(
			@Param("category") @Nullable Category category,
			@Param("ids") Collection<Long> ids
	);

	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("DELETE FROM Transaction t WHERE t.id IN :ids")
	int deleteByIdIn(@Param("ids") Collection<Long> ids);

}
