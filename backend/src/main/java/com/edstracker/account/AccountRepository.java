package com.edstracker.account;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AccountRepository extends JpaRepository<Account, Long> {

	@Query("""
			SELECT COUNT(a) > 0
			FROM Account a
			WHERE LOWER(COALESCE(a.institution, '')) = LOWER(COALESCE(:institution, ''))
				AND LOWER(a.name) = LOWER(:name)
				AND a.type = :type
			""")
	boolean existsDuplicate(
			@Param("institution") String institution,
			@Param("name") String name,
			@Param("type") AccountType type
	);

	@Query("""
			SELECT COUNT(a) > 0
			FROM Account a
			WHERE LOWER(COALESCE(a.institution, '')) = LOWER(COALESCE(:institution, ''))
				AND LOWER(a.name) = LOWER(:name)
				AND a.type = :type
				AND a.id <> :id
			""")
	boolean existsDuplicateExcludingId(
			@Param("institution") String institution,
			@Param("name") String name,
			@Param("type") AccountType type,
			@Param("id") Long id
	);

	List<Account> findByType(AccountType type, Sort sort);

	List<Account> findByInstitutionIgnoreCase(String institution, Sort sort);

	List<Account> findByInstitutionIgnoreCaseAndType(String institution, AccountType type, Sort sort);

}
