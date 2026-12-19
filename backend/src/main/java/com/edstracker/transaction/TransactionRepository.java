package com.edstracker.transaction;

import java.util.Collection;
import java.util.Set;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransactionRepository extends JpaRepository<Transaction, Long>, JpaSpecificationExecutor<Transaction> {

	boolean existsByAccountId(Long accountId);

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
