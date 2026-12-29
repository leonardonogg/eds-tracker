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

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class AccountControllerIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private AccountBalanceSnapshotRepository balanceSnapshotRepository;

	@Autowired
	private TransactionRepository transactionRepository;

	@BeforeEach
	void cleanUp() {
		transactionRepository.deleteAll();
		balanceSnapshotRepository.deleteAll();
		accountRepository.deleteAll();
	}

	@Test
	void supportsFullCrudLifecycleWithTrimmingAndLocationHeader() {
		var createResult = mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  Main Checking  ",
						  "institution": "  Nubank  ",
						  "type": "CHECKING"
						}
						""")
				.exchange();

		Long accountId = accountRepository.findAll().getFirst().getId();
		var createBody = assertThat(createResult)
				.hasStatus(201)
				.hasHeader("Location", "http://localhost/api/accounts/" + accountId)
				.bodyJson();

		createBody.extractingPath("$.id").isEqualTo(accountId.intValue());
		createBody.extractingPath("$.name").isEqualTo("Main Checking");
		createBody.extractingPath("$.institution").isEqualTo("Nubank");
		createBody.extractingPath("$.type").isEqualTo("CHECKING");
		createBody.extractingPath("$.createdAt").isNotNull();
		createBody.extractingPath("$.updatedAt").isNotNull();

		var getBody = assertThat(mockMvc.get().uri("/api/accounts/{id}", accountId))
				.hasStatusOk()
				.bodyJson();
		getBody.extractingPath("$.id").isEqualTo(accountId.intValue());
		getBody.extractingPath("$.name").isEqualTo("Main Checking");

		// Same-account casing change and trimming should succeed
		var updateBody = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", accountId)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  main checking  ",
						  "institution": "  Mercado Pago  ",
						  "type": "SAVINGS"
						}
						"""))
				.hasStatusOk()
				.bodyJson();

		updateBody.extractingPath("$.id").isEqualTo(accountId.intValue());
		updateBody.extractingPath("$.name").isEqualTo("main checking");
		updateBody.extractingPath("$.institution").isEqualTo("Mercado Pago");
		updateBody.extractingPath("$.type").isEqualTo("SAVINGS");

		assertThat(mockMvc.delete().uri("/api/accounts/{id}", accountId))
				.hasStatus(204);

		assertThat(mockMvc.get().uri("/api/accounts/{id}", accountId))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void listsAccountsSortedDeterministicallyAndSupportsFilters() {
		accountRepository.save(new Account("zeta card", "Nubank", AccountType.CREDIT_CARD));
		accountRepository.save(new Account("Alpha Checking", "Nubank", AccountType.CHECKING));
		accountRepository.save(new Account("beta checking", "Mercado Pago", AccountType.CHECKING));

		// Unfiltered list sorted ascending ignoring case
		var allBody = assertThat(mockMvc.get().uri("/api/accounts"))
				.hasStatusOk()
				.bodyJson();
		allBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Alpha Checking", "beta checking", "zeta card");

		// Blank institution treated as unfiltered
		var blankInstBody = assertThat(mockMvc.get()
				.uri("/api/accounts")
				.queryParam("institution", "  "))
				.hasStatusOk()
				.bodyJson();
		blankInstBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Alpha Checking", "beta checking", "zeta card");

		// Filter by institution (case-insensitive, trimmed)
		var instBody = assertThat(mockMvc.get()
				.uri("/api/accounts")
				.queryParam("institution", " nubank "))
				.hasStatusOk()
				.bodyJson();
		instBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Alpha Checking", "zeta card");

		// Filter by type
		var typeBody = assertThat(mockMvc.get().uri("/api/accounts?type=CHECKING"))
				.hasStatusOk()
				.bodyJson();
		typeBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Alpha Checking", "beta checking");

		// Filter by institution and type combined
		var combinedBody = assertThat(mockMvc.get().uri("/api/accounts?institution=NUBANK&type=CREDIT_CARD"))
				.hasStatusOk()
				.bodyJson();
		combinedBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("zeta card");

		// Tie-breaker sort when names match ignoring case: institution (ignore case), type, id
		accountRepository.deleteAll();
		Account nubankSavings = accountRepository.save(new Account("Main", "Nubank", AccountType.SAVINGS));
		Account mercadoChecking = accountRepository.save(new Account("main", "mercado pago", AccountType.CHECKING));
		Account nubankCredit = accountRepository.save(new Account("MAIN", "nubank", AccountType.CREDIT_CARD));
		Account nubankChecking = accountRepository.save(new Account("Main", "Nubank", AccountType.CHECKING));

		var tieSorted = assertThat(mockMvc.get().uri("/api/accounts"))
				.hasStatusOk()
				.bodyJson();
		tieSorted.extractingPath("$[*].id")
				.asArray()
				.containsExactly(
						mercadoChecking.getId().intValue(),
						nubankChecking.getId().intValue(),
						nubankCredit.getId().intValue(),
						nubankSavings.getId().intValue()
				);
	}

	@Test
	void returns400ProblemDetailOnValidationErrors() {
		var blankBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "   ",
						  "institution": "",
						  "type": null
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		blankBody.extractingPath("$.status").isEqualTo(400);
		blankBody.extractingPath("$.title").isEqualTo("Validation Failed");
		blankBody.extractingPath("$.errors.name").isNotNull();
		blankBody.extractingPath("$.errors.type").isNotNull();
		blankBody.extractingPath("$.errors").asMap().doesNotContainKey("institution");

		String tooLongName = "a".repeat(101);
		String tooLongInstitution = "b".repeat(51);
		var sizeBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "%s",
						  "institution": "%s",
						  "type": "CHECKING"
						}
						""".formatted(tooLongName, tooLongInstitution)))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		sizeBody.extractingPath("$.errors.name").asString().contains("100");
		sizeBody.extractingPath("$.errors.institution").asString().contains("50");

		// Padded values whose trimmed length fits column limits should succeed
		String maxName = "a".repeat(100);
		String maxInstitution = "b".repeat(50);
		var paddedBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  %s  ",
						  "institution": "  %s  ",
						  "type": "CHECKING"
						}
						""".formatted(maxName, maxInstitution)))
				.hasStatus(201)
				.bodyJson();
		paddedBody.extractingPath("$.name").isEqualTo(maxName);
		paddedBody.extractingPath("$.institution").isEqualTo(maxInstitution);
	}

	@Test
	void returns404ProblemDetailForMissingIds() {
		assertThat(mockMvc.get().uri("/api/accounts/{id}", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Resource Not Found");

		assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", 99999L)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Updated",
						  "institution": "Nubank",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		assertThat(mockMvc.delete().uri("/api/accounts/{id}", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void allowsSameNameAcrossTypeOrInstitutionAndReturns409OnCompositeDuplicate() {
		var nubankChecking = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Main",
						  "institution": "Nubank",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		nubankChecking.extractingPath("$.name").isEqualTo("Main");

		assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Main",
						  "institution": "Nubank",
						  "type": "CREDIT_CARD"
						}
						"""))
				.hasStatus(201);

		assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Main",
						  "institution": "Mercado Pago",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(201);

		Account mercadoAccount = accountRepository.findAll().stream()
				.filter(account -> account.getInstitution().equals("Mercado Pago"))
				.findFirst()
				.orElseThrow();
		Account nubankCheckingAccount = accountRepository.findAll().stream()
				.filter(account -> account.getInstitution().equals("Nubank") && account.getType() == AccountType.CHECKING)
				.findFirst()
				.orElseThrow();

		// Duplicate (institution, name, type) ignoring case and whitespace -> 409 on POST
		var createConflict = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  main  ",
						  "institution": "  NUBANK  ",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		createConflict.extractingPath("$.status").isEqualTo(409);
		createConflict.extractingPath("$.title").isEqualTo("Conflict");

		// Updating an account to reuse another account's name with a different type -> 200
		Account other = accountRepository.save(new Account("Reserve", "Mercado Pago", AccountType.SAVINGS));
		var updateAllowed = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", other.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Main",
						  "institution": "Mercado Pago",
						  "type": "SAVINGS"
						}
						"""))
				.hasStatusOk()
				.bodyJson();
		updateAllowed.extractingPath("$.name").isEqualTo("Main");
		updateAllowed.extractingPath("$.institution").isEqualTo("Mercado Pago");
		updateAllowed.extractingPath("$.type").isEqualTo("SAVINGS");

		// Updating an account to duplicate another account's (institution, name, type) -> 409
		var updateConflict = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", mercadoAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  MAIN ",
						  "institution": "  nubank  ",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		updateConflict.extractingPath("$.status").isEqualTo(409);
		updateConflict.extractingPath("$.title").isEqualTo("Conflict");

		// Same-account casing update remains allowed -> 200
		assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", nubankCheckingAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "main",
						  "institution": "nubank",
						  "type": "CHECKING"
						}
						"""))
				.hasStatusOk();

		assertThat(accountRepository.findById(mercadoAccount.getId())).get()
				.extracting(Account::getInstitution, Account::getName, Account::getType)
				.containsExactly("Mercado Pago", "Main", AccountType.CHECKING);
	}

	@Test
	void allowsOptionalInstitutionAndEnforcesCoalescedUniqueness() {
		// Omitted institution -> persisted as null
		var omittedBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Nubank",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		omittedBody.extractingPath("$.name").isEqualTo("Nubank");
		omittedBody.extractingPath("$.institution").isNull();
		omittedBody.extractingPath("$.type").isEqualTo("CHECKING");

		Account omittedAccount = accountRepository.findAll().getFirst();
		assertThat(omittedAccount.getInstitution()).isNull();

		// Explicit null institution with different type -> 201
		var explicitNullBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Nubank",
						  "institution": null,
						  "type": "CREDIT_CARD"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		explicitNullBody.extractingPath("$.institution").isNull();

		// Blank institution normalized to null -> 201
		var blankInstBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Nubank",
						  "institution": "   ",
						  "type": "SAVINGS"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		blankInstBody.extractingPath("$.institution").isNull();

		Account savingsAccount = accountRepository.findAll().stream()
				.filter(account -> account.getType() == AccountType.SAVINGS)
				.findFirst()
				.orElseThrow();
		assertThat(savingsAccount.getInstitution()).isNull();

		// Duplicate (null, name, type) ignoring case/whitespace -> 409 without "null" in detail
		var nullDuplicateConflict = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  nubank  ",
						  "institution": "   ",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		nullDuplicateConflict.extractingPath("$.status").isEqualTo(409);
		nullDuplicateConflict.extractingPath("$.title").isEqualTo("Conflict");
		nullDuplicateConflict.extractingPath("$.detail").asString()
				.isEqualTo("Account 'nubank' with type CHECKING already exists")
				.doesNotContain("null");

		// Same (name, type) with non-null institution is distinct under COALESCE -> 201
		var withInstitutionBody = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Nubank",
						  "institution": "Nubank",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(201)
				.bodyJson();
		withInstitutionBody.extractingPath("$.institution").isEqualTo("Nubank");

		Account withInstitution = accountRepository.findAll().stream()
				.filter(account -> account.getInstitution() != null)
				.findFirst()
				.orElseThrow();

		// PUT clearing institution to blank collides with existing null-institution account -> 409
		var updateConflict = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", withInstitution.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "NUBANK",
						  "institution": "   ",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		updateConflict.extractingPath("$.detail").asString()
				.isEqualTo("Account 'NUBANK' with type CHECKING already exists")
				.doesNotContain("null");

		// PUT clearing institution to null when unique -> 200 persisted as null
		var updateClearBody = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", withInstitution.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Nubank Alt",
						  "institution": null,
						  "type": "CHECKING"
						}
						"""))
				.hasStatusOk()
				.bodyJson();
		updateClearBody.extractingPath("$.institution").isNull();
		assertThat(accountRepository.findById(withInstitution.getId())).get()
				.extracting(Account::getInstitution)
				.isNull();

		// PUT same-account casing update with null institution remains allowed -> 200
		assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", omittedAccount.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "nubank",
						  "institution": "   ",
						  "type": "CHECKING"
						}
						"""))
				.hasStatusOk()
				.bodyJson()
				.extractingPath("$.institution").isNull();

		// Restore one account with non-null institution to verify GET filtering
		accountRepository.save(new Account("Wallet", "Nubank", AccountType.SAVINGS));

		var allAccounts = assertThat(mockMvc.get().uri("/api/accounts"))
				.hasStatusOk()
				.bodyJson();
		allAccounts.extractingPath("$").asArray().hasSize(5);

		var filteredByInstitution = assertThat(mockMvc.get()
				.uri("/api/accounts")
				.queryParam("institution", "Nubank"))
				.hasStatusOk()
				.bodyJson();
		filteredByInstitution.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Wallet");
	}

	@Test
	void returns409WhenDeletingAccountWithTransactionsAndCascadesSnapshotsWhenNoTransactions() {
		Account accountWithTx = accountRepository.save(new Account("Checking With Tx", "Nubank", AccountType.CHECKING));
		Transaction tx = transactionRepository.save(new Transaction(
				accountWithTx,
				null,
				LocalDate.of(2026, 12, 10),
				"Coffee",
				new BigDecimal("12.50"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null,
				null
		));

		var conflictBody = assertThat(mockMvc.delete().uri("/api/accounts/{id}", accountWithTx.getId()))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		conflictBody.extractingPath("$.status").isEqualTo(409);
		conflictBody.extractingPath("$.title").isEqualTo("Conflict");
		assertThat(accountRepository.findById(accountWithTx.getId())).isPresent();
		assertThat(transactionRepository.findById(tx.getId())).isPresent();

		Account accountWithSnapshotOnly = accountRepository.save(new Account("Snapshot Only", "Mercado Pago", AccountType.CHECKING));
		AccountBalanceSnapshot snapshot = balanceSnapshotRepository.save(new AccountBalanceSnapshot(
				accountWithSnapshotOnly,
				new BigDecimal("250.00"),
				LocalDate.of(2026, 12, 10),
				BalanceSnapshotSource.MANUAL
		));

		assertThat(mockMvc.delete().uri("/api/accounts/{id}", accountWithSnapshotOnly.getId()))
				.hasStatus(204);
		assertThat(accountRepository.findById(accountWithSnapshotOnly.getId())).isEmpty();
		assertThat(balanceSnapshotRepository.findById(snapshot.getId())).isEmpty();
	}

}
