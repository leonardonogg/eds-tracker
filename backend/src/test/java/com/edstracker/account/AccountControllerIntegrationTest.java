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
	void listsAccountsSortedByNameIgnoreCaseAndSupportsFilters() {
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
		blankBody.extractingPath("$.errors.institution").isNotNull();
		blankBody.extractingPath("$.errors.type").isNotNull();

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
	void returns409ProblemDetailOnCaseInsensitiveDuplicateName() {
		Account first = accountRepository.save(new Account("Nubank Main", "Nubank", AccountType.CHECKING));
		Account second = accountRepository.save(new Account("Mercado Pago", "Mercado Pago", AccountType.CHECKING));

		var createConflict = assertThat(mockMvc.post()
				.uri("/api/accounts")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  nubank main  ",
						  "institution": "Nubank",
						  "type": "SAVINGS"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		createConflict.extractingPath("$.status").isEqualTo(409);
		createConflict.extractingPath("$.title").isEqualTo("Conflict");

		var updateConflict = assertThat(mockMvc.put()
				.uri("/api/accounts/{id}", second.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  NUBANK MAIN ",
						  "institution": "Mercado Pago",
						  "type": "CHECKING"
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		updateConflict.extractingPath("$.status").isEqualTo(409);
		updateConflict.extractingPath("$.title").isEqualTo("Conflict");

		assertThat(accountRepository.findById(first.getId())).isPresent();
		assertThat(accountRepository.findById(second.getId())).get()
				.extracting(Account::getName).isEqualTo("Mercado Pago");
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
