package com.edstracker.account;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AccountBalanceSnapshotRepository extends JpaRepository<AccountBalanceSnapshot, Long> {

	@Query("""
			SELECT s
			FROM AccountBalanceSnapshot s
			WHERE s.account.id = :accountId
			ORDER BY s.asOfDate DESC,
			         CASE WHEN s.source = com.edstracker.account.BalanceSnapshotSource.STATEMENT THEN 0 ELSE 1 END ASC,
			         s.id DESC
			""")
	List<AccountBalanceSnapshot> findAllByAccountIdOrdered(@Param("accountId") Long accountId);

	@Query("""
			SELECT s
			FROM AccountBalanceSnapshot s
			WHERE s.account.id = :accountId
			ORDER BY s.asOfDate DESC,
			         CASE WHEN s.source = com.edstracker.account.BalanceSnapshotSource.STATEMENT THEN 0 ELSE 1 END ASC,
			         s.id DESC
			""")
	List<AccountBalanceSnapshot> findByAccountIdOrdered(@Param("accountId") Long accountId, Pageable pageable);

	default Optional<AccountBalanceSnapshot> findLatestByAccountId(Long accountId) {
		return findByAccountIdOrdered(accountId, PageRequest.of(0, 1)).stream().findFirst();
	}

	Optional<AccountBalanceSnapshot> findByAccountIdAndAsOfDateAndSource(
			Long accountId,
			LocalDate asOfDate,
			BalanceSnapshotSource source
	);

	Optional<AccountBalanceSnapshot> findByIdAndAccountId(Long id, Long accountId);

}
