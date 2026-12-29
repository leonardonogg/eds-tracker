package com.edstracker.account;

import java.util.List;

import com.edstracker.account.dto.AccountRequest;
import com.edstracker.account.dto.AccountResponse;
import com.edstracker.common.exception.ConflictException;
import com.edstracker.common.exception.ResourceNotFoundException;
import com.edstracker.transaction.TransactionRepository;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AccountService {

	private static final Sort DEFAULT_SORT = Sort.by(
			Sort.Order.asc("name").ignoreCase(),
			Sort.Order.asc("institution").ignoreCase(),
			Sort.Order.asc("type"),
			Sort.Order.asc("id")
	);

	private final AccountRepository accountRepository;
	private final TransactionRepository transactionRepository;

	public AccountService(AccountRepository accountRepository, TransactionRepository transactionRepository) {
		this.accountRepository = accountRepository;
		this.transactionRepository = transactionRepository;
	}

	public List<AccountResponse> findAll(String institution, AccountType type) {
		String normalizedInstitution = (institution != null && !institution.isBlank()) ? institution.trim() : null;
		List<Account> accounts;
		if (normalizedInstitution != null && type != null) {
			accounts = accountRepository.findByInstitutionIgnoreCaseAndType(normalizedInstitution, type, DEFAULT_SORT);
		}
		else if (normalizedInstitution != null) {
			accounts = accountRepository.findByInstitutionIgnoreCase(normalizedInstitution, DEFAULT_SORT);
		}
		else if (type != null) {
			accounts = accountRepository.findByType(type, DEFAULT_SORT);
		}
		else {
			accounts = accountRepository.findAll(DEFAULT_SORT);
		}
		return accounts.stream()
				.map(AccountResponse::from)
				.toList();
	}

	public AccountResponse findById(Long id) {
		return AccountResponse.from(findAccountOrThrow(id));
	}

	@Transactional
	public AccountResponse create(AccountRequest request) {
		if (accountRepository.existsDuplicate(
				request.institution(),
				request.name(),
				request.type()
		)) {
			throw duplicateAccountConflict(request);
		}

		Account account = new Account(request.name(), request.institution(), request.type());
		return AccountResponse.from(accountRepository.save(account));
	}

	@Transactional
	public AccountResponse update(Long id, AccountRequest request) {
		Account account = findAccountOrThrow(id);

		if (accountRepository.existsDuplicateExcludingId(
				request.institution(),
				request.name(),
				request.type(),
				id
		)) {
			throw duplicateAccountConflict(request);
		}

		account.setName(request.name());
		account.setInstitution(request.institution());
		account.setType(request.type());
		return AccountResponse.from(accountRepository.saveAndFlush(account));
	}

	@Transactional
	public void delete(Long id) {
		Account account = findAccountOrThrow(id);
		if (transactionRepository.existsByAccountId(id)) {
			throw new ConflictException("Cannot delete account " + id + " because it has existing transactions");
		}
		accountRepository.delete(account);
	}

	private ConflictException duplicateAccountConflict(AccountRequest request) {
		if (request.institution() == null) {
			return new ConflictException(
					"Account '" + request.name()
							+ "' with type " + request.type()
							+ " already exists"
			);
		}
		return new ConflictException(
				"Account '" + request.name()
						+ "' for institution '" + request.institution()
						+ "' with type " + request.type()
						+ " already exists"
		);
	}

	private Account findAccountOrThrow(Long id) {
		return accountRepository.findById(id)
				.orElseThrow(() -> new ResourceNotFoundException("Account " + id + " not found"));
	}

}
