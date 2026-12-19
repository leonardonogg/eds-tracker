package com.edstracker.transaction;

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

public interface TransactionRepository extends JpaRepository<Transaction, Long>, JpaSpecificationExecutor<Transaction> {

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

}
