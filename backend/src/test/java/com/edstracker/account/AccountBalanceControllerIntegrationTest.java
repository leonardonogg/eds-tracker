package com.edstracker.account;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.edstracker.TestcontainersConfiguration;
import com.edstracker.transaction.Transaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionRepository;
import com.edstracker.transaction.TransactionType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class AccountBalanceControllerIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Autowired
	private AccountBalanceService accountBalanceService;

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private AccountBalanceSnapshotRepository balanceSnapshotRepository;

	@Autowired
	private TransactionRepository transactionRepository;

	private Account primaryAccount;
	private Account secondaryAccount;

	@BeforeEach
	void setUp() {
		transactionRepository.deleteAll();
		balanceSnapshotRepository.deleteAll();
		accountRepository.deleteAll();

		primaryAccount = accountRepository.save(new Account("Nubank Checking", "Nubank", AccountType.CHECKING));
		secondaryAccount = accountRepository.save(new Account("Mercado Pago", "Mercado Pago", AccountType.CHECKING));
	}

	@Test
	void listsSnapshotsOrderedByDateDescWithStatementBeforeManualOnTies() {
		var emptyBody = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();
		emptyBody.extractingPath("$").asArray().isEmpty();

		AccountBalanceSnapshot olderManual = saveSnapshot(
				primaryAccount, "100.00", LocalDate.of(2026, 12, 1), BalanceSnapshotSource.MANUAL
		);
		AccountBalanceSnapshot tieManual = saveSnapshot(
				primaryAccount, "200.00", LocalDate.of(2026, 12, 10), BalanceSnapshotSource.MANUAL
		);
		AccountBalanceSnapshot tieStatement = saveSnapshot(
				primaryAccount, "250.00", LocalDate.of(2026, 12, 10), BalanceSnapshotSource.STATEMENT
		);
		AccountBalanceSnapshot newestManual = saveSnapshot(
				primaryAccount, "300.00", LocalDate.of(2026, 12, 15), BalanceSnapshotSource.MANUAL
		);
		// Other account's snapshot must not appear
		saveSnapshot(secondaryAccount, "999.00", LocalDate.of(2026, 12, 20), BalanceSnapshotSource.STATEMENT);

		var listBody = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();

		listBody.extractingPath("$[*].id")
				.asArray()
				.containsExactly(
						newestManual.getId().intValue(),
						tieStatement.getId().intValue(),
						tieManual.getId().intValue(),
						olderManual.getId().intValue()
				);
		listBody.extractingPath("$[*].source")
				.asArray()
				.containsExactly("MANUAL", "STATEMENT", "MANUAL", "MANUAL");
	}

	@Test
	void createsAndUpsertsManualSnapshotsSupportingNegativeZeroAndPositiveBalances() {
		// Positive balance scaled from integer
		var createPositive = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 100,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatus(201)
				.bodyJson();

		Long firstId = balanceSnapshotRepository.findAll().getFirst().getId();
		createPositive.extractingPath("$.id").isEqualTo(firstId.intValue());
		createPositive.extractingPath("$.accountId").isEqualTo(primaryAccount.getId().intValue());
		createPositive.extractingPath("$.asOfDate").isEqualTo("2026-12-10");
		createPositive.extractingPath("$.source").isEqualTo("MANUAL");
		createPositive.extractingPath("$.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("100.00"));
		createPositive.extractingPath("$.createdAt").isNotNull();
		createPositive.extractingPath("$.updatedAt").isNotNull();

		// Same date upsert updates existing MANUAL snapshot with 200 OK
		var upsertExisting = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": -125.45,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatusOk()
				.bodyJson();

		upsertExisting.extractingPath("$.id").isEqualTo(firstId.intValue());
		upsertExisting.extractingPath("$.source").isEqualTo("MANUAL");
		upsertExisting.extractingPath("$.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-125.45"));

		assertThat(balanceSnapshotRepository.findById(firstId)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("-125.45"));

		// Negative zero normalized to 0.00
		var createZero = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": -0.00,
						  "asOfDate": "2026-12-11"
						}
						"""))
				.hasStatus(201)
				.bodyJson();

		createZero.extractingPath("$.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("0.00"));
		assertThat(balanceSnapshotRepository.findByAccountIdAndAsOfDateAndSource(
				primaryAccount.getId(), LocalDate.of(2026, 12, 11), BalanceSnapshotSource.MANUAL
		)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("0.00"));

		// Single decimal value scales to 2 places
		assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 100.5,
						  "asOfDate": "2026-12-12"
						}
						"""))
				.hasStatus(201);
		assertThat(balanceSnapshotRepository.findByAccountIdAndAsOfDateAndSource(
				primaryAccount.getId(), LocalDate.of(2026, 12, 12), BalanceSnapshotSource.MANUAL
		)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("100.50"));
	}

	@Test
	void manualAndStatementSnapshotsCoexistOnSameDateWithoutOverwriting() {
		LocalDate date = LocalDate.of(2026, 12, 10);

		// Create STATEMENT snapshot via shared service helper
		var statementCreated = accountBalanceService.upsertSnapshot(
				primaryAccount.getId(), new BigDecimal("500.00"), date, BalanceSnapshotSource.STATEMENT
		);
		assertThat(statementCreated.source()).isEqualTo(BalanceSnapshotSource.STATEMENT);

		// POST MANUAL on same date must NOT overwrite STATEMENT
		var manualCreated = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 450.00,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		manualCreated.extractingPath("$.source").isEqualTo("MANUAL");
		manualCreated.extractingPath("$.id").isNotEqualTo(statementCreated.id().intValue());

		// Updating STATEMENT via shared helper must NOT overwrite MANUAL
		var statementUpdated = accountBalanceService.upsertSnapshot(
				primaryAccount.getId(), new BigDecimal("525.75"), date, BalanceSnapshotSource.STATEMENT
		);
		assertThat(statementUpdated.id()).isEqualTo(statementCreated.id());
		assertThat(statementUpdated.balance()).isEqualTo(new BigDecimal("525.75"));

		assertThat(balanceSnapshotRepository.findByAccountIdAndAsOfDateAndSource(
				primaryAccount.getId(), date, BalanceSnapshotSource.MANUAL
		)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("450.00"));
	}

	@Test
	void createsAndUpdatesStatementSnapshotViaApiWithoutOverwritingManualAndDefaultsNullSourceToManual() {
		LocalDate date = LocalDate.of(2026, 12, 10);

		// Explicit source=null defaults to MANUAL (201)
		var manualCreated = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 300.00,
						  "asOfDate": "2026-12-10",
						  "source": null
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		manualCreated.extractingPath("$.source").isEqualTo("MANUAL");

		// Explicit source=STATEMENT creates separate snapshot on same date (201)
		var statementCreated = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 420.50,
						  "asOfDate": "2026-12-10",
						  "source": "STATEMENT"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		statementCreated.extractingPath("$.source").isEqualTo("STATEMENT");
		statementCreated.extractingPath("$.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("420.50"));

		// Repeating source=STATEMENT on same date updates in place (200)
		var statementUpdated = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 455.25,
						  "asOfDate": "2026-12-10",
						  "source": "STATEMENT"
						}
						"""))
				.hasStatusOk()
				.bodyJson();
		statementUpdated.extractingPath("$.source").isEqualTo("STATEMENT");
		statementUpdated.extractingPath("$.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("455.25"));

		assertThat(balanceSnapshotRepository.findByAccountIdAndAsOfDateAndSource(
				primaryAccount.getId(), date, BalanceSnapshotSource.MANUAL
		)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("300.00"));
		assertThat(balanceSnapshotRepository.findByAccountIdAndAsOfDateAndSource(
				primaryAccount.getId(), date, BalanceSnapshotSource.STATEMENT
		)).get()
				.extracting(AccountBalanceSnapshot::getBalance)
				.isEqualTo(new BigDecimal("455.25"));

		// Invalid source returns 400 ProblemDetail
		assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 100.00,
						  "asOfDate": "2026-12-10",
						  "source": "INVALID"
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void returns400ProblemDetailOnInvalidBalanceSnapshotPayload() {
		var nullFields = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": null,
						  "asOfDate": null
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		nullFields.extractingPath("$.title").isEqualTo("Validation Failed");
		nullFields.extractingPath("$.errors.balance").isNotNull();
		nullFields.extractingPath("$.errors.asOfDate").isNotNull();

		var tooManyDecimals = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 10.123,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		tooManyDecimals.extractingPath("$.errors.balance").isNotNull();

		var tooManyIntegerDigits = assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", primaryAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 123456789012345678.00,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		tooManyIntegerDigits.extractingPath("$.errors.balance").isNotNull();
	}

	@Test
	void deletesSnapshotAndGuardsAgainstCrossAccountDeletion() {
		AccountBalanceSnapshot primarySnapshot = saveSnapshot(
				primaryAccount, "100.00", LocalDate.of(2026, 12, 10), BalanceSnapshotSource.MANUAL
		);
		AccountBalanceSnapshot secondarySnapshot = saveSnapshot(
				secondaryAccount, "200.00", LocalDate.of(2026, 12, 10), BalanceSnapshotSource.MANUAL
		);

		// Attempting to delete secondary's snapshot via primary's URL returns 404
		assertThat(mockMvc.delete()
				.uri("/api/accounts/{id}/balance-snapshots/{snapshotId}",
						primaryAccount.getId(), secondarySnapshot.getId()))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(balanceSnapshotRepository.findById(secondarySnapshot.getId())).isPresent();

		// Missing snapshot returns 404
		assertThat(mockMvc.delete()
				.uri("/api/accounts/{id}/balance-snapshots/{snapshotId}", primaryAccount.getId(), 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Missing account returns 404
		assertThat(mockMvc.delete()
				.uri("/api/accounts/{id}/balance-snapshots/{snapshotId}", 99999L, primarySnapshot.getId()))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Deleting own snapshot succeeds with 204
		assertThat(mockMvc.delete()
				.uri("/api/accounts/{id}/balance-snapshots/{snapshotId}",
						primaryAccount.getId(), primarySnapshot.getId()))
				.hasStatus(204);
		assertThat(balanceSnapshotRepository.findById(primarySnapshot.getId())).isEmpty();
	}

	@Test
	void reconcilesBalanceWithNoSnapshots() {
		// Empty account: 0.00 estimated, null reconciliation fields
		var emptyBody = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();

		emptyBody.extractingPath("$.accountId").isEqualTo(primaryAccount.getId().intValue());
		emptyBody.extractingPath("$.latestSnapshot").isNull();
		emptyBody.extractingPath("$.trackedTotalUpToSnapshot").isNull();
		emptyBody.extractingPath("$.untrackedDifference").isNull();
		emptyBody.extractingPath("$.trackedDeltaAfterSnapshot").isNull();
		emptyBody.extractingPath("$.estimatedCurrentBalance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("0.00"));

		// Add inflows and outflows across types on primary, plus unrelated transaction on secondary
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 1), "Salary", "1000.00", TransactionType.INCOME, TransactionDirection.INFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 2), "Rent", "400.25", TransactionType.EXPENSE, TransactionDirection.OUTFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 3), "Refund", "50.50", TransactionType.REFUND, TransactionDirection.INFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 4), "Savings move", "100.00", TransactionType.SAVING, TransactionDirection.OUTFLOW);
		saveTransaction(secondaryAccount, LocalDate.of(2026, 12, 4), "Other", "999.99", TransactionType.INCOME, TransactionDirection.INFLOW);

		// 1000.00 - 400.25 + 50.50 - 100.00 = 550.25
		var withTxBody = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();

		withTxBody.extractingPath("$.latestSnapshot").isNull();
		withTxBody.extractingPath("$.trackedTotalUpToSnapshot").isNull();
		withTxBody.extractingPath("$.untrackedDifference").isNull();
		withTxBody.extractingPath("$.trackedDeltaAfterSnapshot").isNull();
		withTxBody.extractingPath("$.estimatedCurrentBalance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("550.25"));
	}

	@Test
	void reconcilesBalanceWithTransactionsBeforeOnAndAfterSnapshotDate() {
		LocalDate snapshotDate = LocalDate.of(2026, 12, 10);
		saveSnapshot(primaryAccount, "1000.00", snapshotDate, BalanceSnapshotSource.MANUAL);

		// Before snapshot date: +500.00 - 120.50 = +379.50
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 5), "Salary", "500.00", TransactionType.INCOME, TransactionDirection.INFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 8), "Groceries", "120.50", TransactionType.EXPENSE, TransactionDirection.OUTFLOW);

		// On snapshot date (included in trackedTotalUpToSnapshot): +20.50
		saveTransaction(primaryAccount, snapshotDate, "Transfer in", "20.50", TransactionType.TRANSFER, TransactionDirection.INFLOW);

		// After snapshot date (trackedDeltaAfterSnapshot): -75.25 + 15.00 = -60.25
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 11), "Dinner", "75.25", TransactionType.EXPENSE, TransactionDirection.OUTFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 12), "Cashback", "15.00", TransactionType.REFUND, TransactionDirection.INFLOW);

		// Other account noise
		saveTransaction(secondaryAccount, snapshotDate, "Noise", "999.00", TransactionType.INCOME, TransactionDirection.INFLOW);

		// trackedTotalUpToSnapshot = 500.00 - 120.50 + 20.50 = 400.00
		// untrackedDifference      = 1000.00 - 400.00 = 600.00
		// trackedDeltaAfterSnapshot= -75.25 + 15.00 = -60.25
		// estimatedCurrentBalance  = 1000.00 + (-60.25) = 939.75
		var body = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.accountId").isEqualTo(primaryAccount.getId().intValue());
		body.extractingPath("$.latestSnapshot.asOfDate").isEqualTo("2026-12-10");
		body.extractingPath("$.latestSnapshot.source").isEqualTo("MANUAL");
		body.extractingPath("$.latestSnapshot.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("1000.00"));
		body.extractingPath("$.trackedTotalUpToSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("400.00"));
		body.extractingPath("$.untrackedDifference").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("600.00"));
		body.extractingPath("$.trackedDeltaAfterSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-60.25"));
		body.extractingPath("$.estimatedCurrentBalance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("939.75"));
	}

	@Test
	void reconcilesNegativeSnapshotAndPrefersStatementOverManualOnSameDate() {
		LocalDate tieDate = LocalDate.of(2026, 12, 10);
		// Save STATEMENT first, then MANUAL later — STATEMENT must still win
		AccountBalanceSnapshot statement = saveSnapshot(
				primaryAccount, "-200.00", tieDate, BalanceSnapshotSource.STATEMENT
		);
		saveSnapshot(primaryAccount, "50.00", tieDate, BalanceSnapshotSource.MANUAL);

		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 9), "Charge", "100.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW);
		saveTransaction(primaryAccount, LocalDate.of(2026, 12, 11), "Fee", "25.50", TransactionType.EXPENSE, TransactionDirection.OUTFLOW);

		// trackedTotalUpToSnapshot  = -100.00
		// untrackedDifference       = -200.00 - (-100.00) = -100.00
		// trackedDeltaAfterSnapshot = -25.50
		// estimatedCurrentBalance   = -200.00 + (-25.50) = -225.50
		var body = assertThat(mockMvc.get()
				.uri("/api/accounts/{id}/balance", primaryAccount.getId()))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.latestSnapshot.id").isEqualTo(statement.getId().intValue());
		body.extractingPath("$.latestSnapshot.source").isEqualTo("STATEMENT");
		body.extractingPath("$.latestSnapshot.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-200.00"));
		body.extractingPath("$.trackedTotalUpToSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-100.00"));
		body.extractingPath("$.untrackedDifference").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-100.00"));
		body.extractingPath("$.trackedDeltaAfterSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-25.50"));
		body.extractingPath("$.estimatedCurrentBalance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("-225.50"));
	}

	@Test
	void returns404ProblemDetailForMissingAccountAcrossEndpoints() {
		assertThat(mockMvc.get().uri("/api/accounts/{id}/balance-snapshots", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		assertThat(mockMvc.post()
				.uri("/api/accounts/{id}/balance-snapshots", 99999L)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "balance": 10.00,
						  "asOfDate": "2026-12-10"
						}
						"""))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		assertThat(mockMvc.get().uri("/api/accounts/{id}/balance", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void upsertSnapshotRejectsNullArguments() {
		LocalDate date = LocalDate.of(2026, 12, 10);

		assertThatThrownBy(() -> accountBalanceService.upsertSnapshot(
				primaryAccount.getId(), null, date, BalanceSnapshotSource.STATEMENT
		))
				.isInstanceOf(NullPointerException.class)
				.hasMessageContaining("balance");

		assertThatThrownBy(() -> accountBalanceService.upsertSnapshot(
				primaryAccount.getId(), new BigDecimal("100.00"), null, BalanceSnapshotSource.STATEMENT
		))
				.isInstanceOf(NullPointerException.class)
				.hasMessageContaining("asOfDate");

		assertThatThrownBy(() -> accountBalanceService.upsertSnapshot(
				primaryAccount.getId(), new BigDecimal("100.00"), date, null
		))
				.isInstanceOf(NullPointerException.class)
				.hasMessageContaining("source");
	}

	private AccountBalanceSnapshot saveSnapshot(
			Account account,
			String balance,
			LocalDate asOfDate,
			BalanceSnapshotSource source
	) {
		return balanceSnapshotRepository.save(
				new AccountBalanceSnapshot(account, new BigDecimal(balance), asOfDate, source)
		);
	}

	private Transaction saveTransaction(
			Account account,
			LocalDate date,
			String description,
			String amount,
			TransactionType type,
			TransactionDirection direction
	) {
		return transactionRepository.save(new Transaction(
				account,
				null,
				date,
				description,
				new BigDecimal(amount),
				type,
				direction,
				null,
				null
		));
	}

}
