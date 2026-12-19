package com.edstracker.account;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AccountRepository extends JpaRepository<Account, Long> {

	boolean existsByNameIgnoreCase(String name);

	boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);

	List<Account> findByType(AccountType type, Sort sort);

	List<Account> findByInstitutionIgnoreCase(String institution, Sort sort);

	List<Account> findByInstitutionIgnoreCaseAndType(String institution, AccountType type, Sort sort);

}
