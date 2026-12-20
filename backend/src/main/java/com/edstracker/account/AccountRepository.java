package com.edstracker.account;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AccountRepository extends JpaRepository<Account, Long> {

	boolean existsByInstitutionIgnoreCaseAndNameIgnoreCaseAndType(
			String institution,
			String name,
			AccountType type
	);

	boolean existsByInstitutionIgnoreCaseAndNameIgnoreCaseAndTypeAndIdNot(
			String institution,
			String name,
			AccountType type,
			Long id
	);

	List<Account> findByType(AccountType type, Sort sort);

	List<Account> findByInstitutionIgnoreCase(String institution, Sort sort);

	List<Account> findByInstitutionIgnoreCaseAndType(String institution, AccountType type, Sort sort);

}
