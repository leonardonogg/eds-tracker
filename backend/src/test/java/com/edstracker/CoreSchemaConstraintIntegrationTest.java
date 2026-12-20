package com.edstracker;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import com.edstracker.account.Account;
import com.edstracker.account.AccountBalanceSnapshot;
import com.edstracker.account.AccountBalanceSnapshotRepository;
import com.edstracker.account.AccountRepository;
import com.edstracker.account.AccountType;
import com.edstracker.account.BalanceSnapshotSource;
import com.edstracker.category.Category;
import com.edstracker.category.CategoryRepository;
import com.edstracker.transaction.Transaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionRepository;
import com.edstracker.transaction.TransactionType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class CoreSchemaConstraintIntegrationTest {

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private AccountBalanceSnapshotRepository balanceSnapshotRepository;

	@Autowired
	private CategoryRepository categoryRepository;

	@Autowired
	private TransactionRepository transactionRepository;

	@BeforeEach
	void cleanUp() {
		transactionRepository.deleteAll();
		balanceSnapshotRepository.deleteAll();
		accountRepository.deleteAll();
		categoryRepository.deleteAll();
	}

	@Test
	void persistsEntitiesWithExactBigDecimalScaleAndTimestamps() {
		Account account = accountRepository.save(new Account("Main Checking", "Nubank", AccountType.CHECKING));
		Category category = categoryRepository.save(new Category("Groceries"));

		Transaction transaction = transactionRepository.save(new Transaction(
				account,
				category,
				LocalDate.of(2026, 12, 1),
				"Supermarket purchase",
				new BigDecimal("1234.50"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				"ext-001",
				"a".repeat(64)
		));

		AccountBalanceSnapshot negativeSnapshot = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("-42.10"),
				LocalDate.of(2026, 12, 1),
				BalanceSnapshotSource.STATEMENT
		));
		AccountBalanceSnapshot zeroSnapshot = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("0.00"),
				LocalDate.of(2026, 12, 2),
				BalanceSnapshotSource.MANUAL
		));

		AccountBalanceSnapshot unpaddedSnapshot = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("10"),
				LocalDate.of(2026, 12, 3),
				BalanceSnapshotSource.MANUAL
		));

		Transaction reloadedTx = transactionRepository.findById(transaction.getId()).orElseThrow();
		assertThat(reloadedTx.getAmount()).isEqualTo(new BigDecimal("1234.50"));
		assertThat(reloadedTx.getAmount().scale()).isEqualTo(2);
		assertThat(reloadedTx.getCreatedAt()).isNotNull();
		assertThat(reloadedTx.getUpdatedAt()).isNotNull();
		assertThat(reloadedTx.getExternalId()).isEqualTo("ext-001");
		assertThat(reloadedTx.getFingerprint()).isEqualTo("a".repeat(64));

		AccountBalanceSnapshot reloadedNegative = balanceSnapshotRepository.findById(negativeSnapshot.getId()).orElseThrow();
		assertThat(reloadedNegative.getBalance()).isEqualTo(new BigDecimal("-42.10"));
		assertThat(reloadedNegative.getBalance().scale()).isEqualTo(2);
		assertThat(reloadedNegative.getCreatedAt()).isNotNull();
		assertThat(reloadedNegative.getUpdatedAt()).isNotNull();

		AccountBalanceSnapshot reloadedZero = balanceSnapshotRepository.findById(zeroSnapshot.getId()).orElseThrow();
		assertThat(reloadedZero.getBalance()).isEqualTo(new BigDecimal("0.00"));
		assertThat(reloadedZero.getBalance().scale()).isEqualTo(2);

		AccountBalanceSnapshot reloadedUnpadded = balanceSnapshotRepository.findById(unpaddedSnapshot.getId()).orElseThrow();
		assertThat(reloadedUnpadded.getBalance()).isEqualTo(new BigDecimal("10.00"));
		assertThat(reloadedUnpadded.getBalance().scale()).isEqualTo(2);
	}

	@ParameterizedTest
	@CsvSource({ "0.00", "-10.00" })
	void rejectsNonPositiveTransactionAmount(String rawAmount) {
		Account account = accountRepository.save(new Account("Checking", "Nubank", AccountType.CHECKING));
		Transaction transaction = new Transaction(
				account,
				null,
				LocalDate.of(2026, 12, 1),
				"Invalid amount",
				new BigDecimal(rawAmount),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null,
				null
		);

		assertThatThrownBy(() -> transactionRepository.saveAndFlush(transaction))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("transactions_amount_check");
	}

	@ParameterizedTest
	@CsvSource({
			"INCOME, OUTFLOW",
			"REFUND, OUTFLOW",
			"EXPENSE, INFLOW"
	})
	void rejectsInvalidTypeAndDirectionPair(TransactionType type, TransactionDirection direction) {
		Account account = accountRepository.save(new Account("Checking", "Nubank", AccountType.CHECKING));
		Transaction transaction = new Transaction(
				account,
				null,
				LocalDate.of(2026, 12, 1),
				"Invalid pairing",
				new BigDecimal("10.00"),
				type,
				direction,
				null,
				null
		);

		assertThatThrownBy(() -> transactionRepository.saveAndFlush(transaction))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("chk_transactions_type_direction");
	}

	@ParameterizedTest
	@CsvSource({
			"INCOME, INFLOW",
			"REFUND, INFLOW",
			"EXPENSE, OUTFLOW",
			"TRANSFER, INFLOW",
			"TRANSFER, OUTFLOW",
			"SAVING, INFLOW",
			"SAVING, OUTFLOW"
	})
	void allowsValidTypeAndDirectionPair(TransactionType type, TransactionDirection direction) {
		Account account = accountRepository.save(new Account("Checking", "Nubank", AccountType.CHECKING));
		Transaction saved = transactionRepository.saveAndFlush(new Transaction(
				account,
				null,
				LocalDate.of(2026, 12, 1),
				"Valid pairing",
				new BigDecimal("25.00"),
				type,
				direction,
				null,
				null
		));

		assertThat(saved.getId()).isNotNull();
	}

	@Test
	void enforcesCaseInsensitiveCompositeAccountUniquenessAndUniqueCategoryNames() {
		accountRepository.save(new Account("Main", "Nubank", AccountType.CHECKING));
		assertThatThrownBy(() -> accountRepository.saveAndFlush(
				new Account("main", "nubank", AccountType.CHECKING)
		))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("uq_accounts_institution_name_type_lower");

		Account sameNameDifferentType = accountRepository.saveAndFlush(
				new Account("Main", "Nubank", AccountType.CREDIT_CARD)
		);
		Account sameNameDifferentInstitution = accountRepository.saveAndFlush(
				new Account("Main", "Mercado Pago", AccountType.CHECKING)
		);
		assertThat(sameNameDifferentType.getId()).isNotNull();
		assertThat(sameNameDifferentInstitution.getId()).isNotNull();

		categoryRepository.save(new Category("Food"));
		assertThatThrownBy(() -> categoryRepository.saveAndFlush(
				new Category("FOOD")
		))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("uq_categories_name_lower");
	}

	@Test
	void enforcesUniqueAccountFingerprintWhileAllowingCrossAccountAndMultipleNulls() {
		Account first = accountRepository.save(new Account("Account 1", "Nubank", AccountType.CHECKING));
		Account second = accountRepository.save(new Account("Account 2", "Mercado Pago", AccountType.CHECKING));
		String fingerprint = "f".repeat(64);

		transactionRepository.save(buildTransaction(first, null, fingerprint));

		assertThatThrownBy(() -> transactionRepository.saveAndFlush(buildTransaction(first, null, fingerprint)))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("uq_transactions_account_fingerprint");

		Transaction otherAccountTx = transactionRepository.save(buildTransaction(second, null, fingerprint));
		assertThat(otherAccountTx.getId()).isNotNull();

		Transaction firstNullTx = transactionRepository.save(buildTransaction(first, null, null));
		Transaction secondNullTx = transactionRepository.save(buildTransaction(first, null, null));
		assertThat(firstNullTx.getId()).isNotEqualTo(secondNullTx.getId());
	}

	@Test
	void enforcesUniqueBalanceSnapshotPerAccountDateAndSource() {
		Account account = accountRepository.save(new Account("Checking", "Mercado Pago", AccountType.CHECKING));
		LocalDate date = LocalDate.of(2026, 12, 10);

		balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("100.00"),
				date,
				BalanceSnapshotSource.STATEMENT
		));

		assertThatThrownBy(() -> balanceSnapshotRepository.saveAndFlush(new AccountBalanceSnapshot(
				account,
				new BigDecimal("120.00"),
				date,
				BalanceSnapshotSource.STATEMENT
		)))
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasStackTraceContaining("uq_balance_snapshots_account_date_source");

		AccountBalanceSnapshot manualSameDate = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("105.00"),
				date,
				BalanceSnapshotSource.MANUAL
		));
		assertThat(manualSameDate.getId()).isNotNull();
	}

	@Test
	void enforcesRestrictDeleteOnAccountWithTransactions() {
		Account account = accountRepository.save(new Account("Checking", "Nubank", AccountType.CHECKING));
		transactionRepository.save(buildTransaction(account, null, "1".repeat(64)));

		assertThatThrownBy(() -> accountRepository.deleteById(account.getId()))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void enforcesSetNullDeleteOnCategoryLinkedToTransaction() {
		Account account = accountRepository.save(new Account("Checking", "Nubank", AccountType.CHECKING));
		Category category = categoryRepository.save(new Category("Dining"));
		Transaction transaction = transactionRepository.save(buildTransaction(account, category, "2".repeat(64)));

		categoryRepository.deleteById(category.getId());

		Transaction reloaded = transactionRepository.findById(transaction.getId()).orElseThrow();
		assertThat(reloaded.getCategory()).isNull();
	}

	@Test
	void enforcesCascadeDeleteOnAccountBalanceSnapshots() {
		Account account = accountRepository.save(new Account("Checking", "Mercado Pago", AccountType.CHECKING));
		AccountBalanceSnapshot snapshot = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				account,
				new BigDecimal("500.00"),
				LocalDate.of(2026, 12, 10),
				BalanceSnapshotSource.STATEMENT
		));

		accountRepository.deleteById(account.getId());

		assertThat(balanceSnapshotRepository.findById(snapshot.getId())).isEmpty();
	}

	@Test
	void findsExistingFingerprintsScopedToAccount() {
		Account first = accountRepository.save(new Account("Account 1", "Nubank", AccountType.CHECKING));
		Account second = accountRepository.save(new Account("Account 2", "Nubank", AccountType.CREDIT_CARD));

		String fp1 = "1".repeat(64);
		String fp2 = "2".repeat(64);
		String fpOther = "3".repeat(64);
		String fpMissing = "4".repeat(64);

		transactionRepository.save(buildTransaction(first, null, fp1));
		transactionRepository.save(buildTransaction(first, null, fp2));
		transactionRepository.save(buildTransaction(first, null, null));
		transactionRepository.save(buildTransaction(second, null, fpOther));

		Set<String> found = transactionRepository.findExistingFingerprints(
				first.getId(),
				List.of(fp1, fpOther, fpMissing)
		);

		assertThat(found).containsExactly(fp1);
		assertThat(transactionRepository.findExistingFingerprints(first.getId(), List.of())).isEmpty();
	}

	private Transaction buildTransaction(Account account, Category category, String fingerprint) {
		return new Transaction(
				account,
				category,
				LocalDate.of(2026, 12, 15),
				"Sample transaction",
				new BigDecimal("50.00"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null,
				fingerprint
		);
	}

}
