package com.edstracker.importer;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import com.edstracker.TestcontainersConfiguration;
import com.edstracker.account.Account;
import com.edstracker.account.AccountBalanceSnapshot;
import com.edstracker.account.AccountBalanceSnapshotRepository;
import com.edstracker.account.AccountRepository;
import com.edstracker.account.AccountType;
import com.edstracker.account.BalanceSnapshotSource;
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
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ImportControllerIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private AccountBalanceSnapshotRepository balanceSnapshotRepository;

	@Autowired
	private TransactionRepository transactionRepository;

	private Account checkingAccount;
	private Account creditCardAccount;
	private Account savingsAccount;

	@BeforeEach
	void setUp() {
		transactionRepository.deleteAll();
		balanceSnapshotRepository.deleteAll();
		accountRepository.deleteAll();

		checkingAccount = accountRepository.save(new Account("Nubank Checking", "Nubank", AccountType.CHECKING));
		creditCardAccount = accountRepository.save(new Account("Nubank Card", "Nubank", AccountType.CREDIT_CARD));
		savingsAccount = accountRepository.save(new Account("Reserve", "Nubank", AccountType.SAVINGS));
	}

	@Test
	void importsNubankCheckingFixtureThenSkipsDuplicatesOnReimportAndOverlap() throws IOException {
		byte[] fixture = loadFixture("fixtures/nubank-checking-sample.csv");

		var firstImport = assertThat(upload(checkingAccount.getId(), "nubank-checking.csv", fixture))
				.hasStatusOk()
				.bodyJson();

		firstImport.extractingPath("$.accountId").isEqualTo(checkingAccount.getId().intValue());
		firstImport.extractingPath("$.detectedFormat").isEqualTo("NUBANK_CHECKING");
		firstImport.extractingPath("$.totalRows").isEqualTo(5);
		firstImport.extractingPath("$.importedCount").isEqualTo(5);
		firstImport.extractingPath("$.skippedDuplicatesCount").isEqualTo(0);
		firstImport.extractingPath("$.balanceSnapshotUpdated").isEqualTo(false);
		firstImport.extractingPath("$.detectedBalanceSnapshot").isNull();

		List<Transaction> saved = transactionRepository.findAll();
		assertThat(saved).hasSize(5);
		assertThat(saved).allSatisfy(tx -> {
			assertThat(tx.getCategory()).isNull();
			assertThat(tx.getExternalId()).isNotBlank();
			assertThat(tx.getFingerprint()).hasSize(64);
		});
		assertThat(saved)
				.filteredOn(tx -> tx.getExternalId().equals("11111111-1111-4111-8111-111111111103"))
				.singleElement()
				.satisfies(tx -> {
					assertThat(tx.getType()).isEqualTo(TransactionType.TRANSFER);
					assertThat(tx.getDirection()).isEqualTo(TransactionDirection.OUTFLOW);
					assertThat(tx.getAmount()).isEqualByComparingTo("820.50");
				});

		// Re-import identical file
		var reimport = assertThat(upload(checkingAccount.getId(), "nubank-checking.csv", fixture))
				.hasStatusOk()
				.bodyJson();
		reimport.extractingPath("$.totalRows").isEqualTo(5);
		reimport.extractingPath("$.importedCount").isEqualTo(0);
		reimport.extractingPath("$.skippedDuplicatesCount").isEqualTo(5);
		reimport.extractingPath("$.balanceSnapshotUpdated").isEqualTo(false);
		assertThat(transactionRepository.count()).isEqualTo(5);

		// Overlapping file with 2 existing rows and 1 new row
		byte[] overlap = """
				Data,Valor,Identificador,Descrição
				05/11/2026,-820.50,11111111-1111-4111-8111-111111111103,Pagamento de fatura
				08/11/2026,100.00,11111111-1111-4111-8111-111111111105,Resgate RDB
				10/11/2026,-19.90,11111111-1111-4111-8111-111111111199,Assinatura Exemplo
				""".getBytes(StandardCharsets.UTF_8);

		var overlapImport = assertThat(upload(checkingAccount.getId(), "overlap.csv", overlap))
				.hasStatusOk()
				.bodyJson();
		overlapImport.extractingPath("$.totalRows").isEqualTo(3);
		overlapImport.extractingPath("$.importedCount").isEqualTo(1);
		overlapImport.extractingPath("$.skippedDuplicatesCount").isEqualTo(2);
		assertThat(transactionRepository.count()).isEqualTo(6);
	}

	@Test
	void skipsIntraFileDuplicateExternalIds() {
		byte[] csv = """
				Data,Valor,Identificador,Descrição
				01/11/2026,-50.00,dup-ext-001,Padaria Exemplo
				01/11/2026,-50.00,dup-ext-001,Padaria Exemplo
				""".getBytes(StandardCharsets.UTF_8);

		var body = assertThat(upload(checkingAccount.getId(), "dup.csv", csv))
				.hasStatusOk()
				.bodyJson();
		body.extractingPath("$.totalRows").isEqualTo(2);
		body.extractingPath("$.importedCount").isEqualTo(1);
		body.extractingPath("$.skippedDuplicatesCount").isEqualTo(1);
		assertThat(transactionRepository.count()).isEqualTo(1);
	}

	@Test
	void importsNubankCreditCardKeepingIdenticalSameDayChargesAndSkippingOnReimport() throws IOException {
		byte[] fixture = loadFixture("fixtures/nubank-credit-card-sample.csv");

		var firstImport = assertThat(upload(creditCardAccount.getId(), "nubank-card.csv", fixture))
				.hasStatusOk()
				.bodyJson();
		firstImport.extractingPath("$.accountId").isEqualTo(creditCardAccount.getId().intValue());
		firstImport.extractingPath("$.detectedFormat").isEqualTo("NUBANK_CREDIT_CARD");
		firstImport.extractingPath("$.totalRows").isEqualTo(5);
		firstImport.extractingPath("$.importedCount").isEqualTo(5);
		firstImport.extractingPath("$.skippedDuplicatesCount").isEqualTo(0);
		firstImport.extractingPath("$.balanceSnapshotUpdated").isEqualTo(false);
		firstImport.extractingPath("$.detectedBalanceSnapshot").isNull();

		List<Transaction> identicalCharges = transactionRepository.findAll().stream()
				.filter(tx -> tx.getDescription().equals("Cafe Exemplo"))
				.toList();
		assertThat(identicalCharges).hasSize(2);
		assertThat(identicalCharges).allSatisfy(tx -> {
			assertThat(tx.getExternalId()).isNull();
			assertThat(tx.getAmount()).isEqualByComparingTo("24.50");
			assertThat(tx.getTransactionDate()).isEqualTo(LocalDate.of(2026, 11, 2));
			assertThat(tx.getFingerprint()).hasSize(64);
		});
		assertThat(identicalCharges.get(0).getFingerprint())
				.isNotEqualTo(identicalCharges.get(1).getFingerprint());

		// Re-import skips all 5 rows including both identical same-day charges
		var reimport = assertThat(upload(creditCardAccount.getId(), "nubank-card.csv", fixture))
				.hasStatusOk()
				.bodyJson();
		reimport.extractingPath("$.totalRows").isEqualTo(5);
		reimport.extractingPath("$.importedCount").isEqualTo(0);
		reimport.extractingPath("$.skippedDuplicatesCount").isEqualTo(5);
		assertThat(transactionRepository.count()).isEqualTo(5);
	}

	@Test
	void editingImportedTransactionPreservesDeduplicationOnReimport() throws IOException {
		byte[] fixture = loadFixture("fixtures/nubank-checking-sample.csv");
		assertThat(upload(checkingAccount.getId(), "nubank-checking.csv", fixture)).hasStatusOk();

		Transaction target = transactionRepository.findAll().stream()
				.filter(tx -> tx.getExternalId().equals("11111111-1111-4111-8111-111111111102"))
				.findFirst()
				.orElseThrow();
		String originalFingerprint = target.getFingerprint();

		assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", target.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": null,
						  "transactionDate": "2026-11-04",
						  "description": "Padaria Edited",
						  "amount": 50.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(checkingAccount.getId())))
				.hasStatusOk();

		var reimport = assertThat(upload(checkingAccount.getId(), "nubank-checking.csv", fixture))
				.hasStatusOk()
				.bodyJson();
		reimport.extractingPath("$.importedCount").isEqualTo(0);
		reimport.extractingPath("$.skippedDuplicatesCount").isEqualTo(5);
		assertThat(transactionRepository.count()).isEqualTo(5);

		Transaction updated = transactionRepository.findById(target.getId()).orElseThrow();
		assertThat(updated.getDescription()).isEqualTo("Padaria Edited");
		assertThat(updated.getAmount()).isEqualByComparingTo("50.00");
		assertThat(updated.getTransactionDate()).isEqualTo(LocalDate.of(2026, 11, 4));
		assertThat(updated.getFingerprint()).isEqualTo(originalFingerprint);
	}

	@Test
	void importsMercadoPagoFixtureAndUpsertsStatementBalanceSnapshot() throws IOException {
		byte[] fixture = loadFixture("fixtures/mercado-pago-checking-sample.csv");

		var firstImport = assertThat(upload(checkingAccount.getId(), "mercado-pago.csv", fixture))
				.hasStatusOk()
				.bodyJson();
		firstImport.extractingPath("$.accountId").isEqualTo(checkingAccount.getId().intValue());
		firstImport.extractingPath("$.detectedFormat").isEqualTo("MERCADO_PAGO_CHECKING");
		firstImport.extractingPath("$.totalRows").isEqualTo(5);
		firstImport.extractingPath("$.importedCount").isEqualTo(5);
		firstImport.extractingPath("$.skippedDuplicatesCount").isEqualTo(0);
		firstImport.extractingPath("$.balanceSnapshotUpdated").isEqualTo(true);
		firstImport.extractingPath("$.detectedBalanceSnapshot.asOfDate").isEqualTo("2026-11-10");
		firstImport.extractingPath("$.detectedBalanceSnapshot.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("350.00"));

		var balance = assertThat(mockMvc.get().uri("/api/accounts/{id}/balance", checkingAccount.getId()))
				.hasStatusOk()
				.bodyJson();
		balance.extractingPath("$.latestSnapshot.source").isEqualTo("STATEMENT");
		balance.extractingPath("$.latestSnapshot.asOfDate").isEqualTo("2026-11-10");
		balance.extractingPath("$.latestSnapshot.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("350.00"));
		balance.extractingPath("$.trackedTotalUpToSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("250.00"));
		balance.extractingPath("$.untrackedDifference").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("100.00"));
		balance.extractingPath("$.trackedDeltaAfterSnapshot").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("0.00"));
		balance.extractingPath("$.estimatedCurrentBalance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("350.00"));

		// Re-import with updated FINAL_BALANCE for the same max RELEASE_DATE updates in place
		String updatedCsv = new String(fixture, StandardCharsets.UTF_8)
				.replace("100,00;1.050,00;-800,00;350,00", "100,00;1.050,00;-800,00;425,75");
		var reimport = assertThat(upload(
				checkingAccount.getId(),
				"mercado-pago-updated.csv",
				updatedCsv.getBytes(StandardCharsets.UTF_8)
		))
				.hasStatusOk()
				.bodyJson();
		reimport.extractingPath("$.importedCount").isEqualTo(0);
		reimport.extractingPath("$.skippedDuplicatesCount").isEqualTo(5);
		reimport.extractingPath("$.balanceSnapshotUpdated").isEqualTo(true);

		List<AccountBalanceSnapshot> snapshots = balanceSnapshotRepository.findAll();
		assertThat(snapshots).singleElement().satisfies(snapshot -> {
			assertThat(snapshot.getSource()).isEqualTo(BalanceSnapshotSource.STATEMENT);
			assertThat(snapshot.getAsOfDate()).isEqualTo(LocalDate.of(2026, 11, 10));
			assertThat(snapshot.getBalance()).isEqualByComparingTo("425.75");
		});
	}

	@Test
	void importsMercadoPagoWithApplyBalanceSnapshotFalseWithoutWritingSnapshot() throws IOException {
		byte[] fixture = loadFixture("fixtures/mercado-pago-checking-sample.csv");

		var body = assertThat(upload(checkingAccount.getId(), "mercado-pago.csv", fixture)
				.param("applyBalanceSnapshot", "false"))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.accountId").isEqualTo(checkingAccount.getId().intValue());
		body.extractingPath("$.detectedFormat").isEqualTo("MERCADO_PAGO_CHECKING");
		body.extractingPath("$.totalRows").isEqualTo(5);
		body.extractingPath("$.importedCount").isEqualTo(5);
		body.extractingPath("$.skippedDuplicatesCount").isEqualTo(0);
		body.extractingPath("$.balanceSnapshotUpdated").isEqualTo(false);
		body.extractingPath("$.detectedBalanceSnapshot.asOfDate").isEqualTo("2026-11-10");
		body.extractingPath("$.detectedBalanceSnapshot.balance").asNumber()
				.satisfies(val -> assertThat(new BigDecimal(val.toString())).isEqualByComparingTo("350.00"));

		assertThat(transactionRepository.count()).isEqualTo(5);
		assertThat(balanceSnapshotRepository.count()).isZero();
	}

	@Test
	void rejectsInvalidApplyBalanceSnapshotParameter() throws IOException {
		byte[] fixture = loadFixture("fixtures/nubank-checking-sample.csv");

		assertThat(upload(checkingAccount.getId(), "nubank-checking.csv", fixture)
				.param("applyBalanceSnapshot", "invalid"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void importsHeaderOnlyStatementWithZeroRows() {
		byte[] headerOnly = "Data,Valor,Identificador,Descrição\n".getBytes(StandardCharsets.UTF_8);

		var body = assertThat(upload(checkingAccount.getId(), "empty-rows.csv", headerOnly))
				.hasStatusOk()
				.bodyJson();
		body.extractingPath("$.detectedFormat").isEqualTo("NUBANK_CHECKING");
		body.extractingPath("$.totalRows").isEqualTo(0);
		body.extractingPath("$.importedCount").isEqualTo(0);
		body.extractingPath("$.skippedDuplicatesCount").isEqualTo(0);
		body.extractingPath("$.balanceSnapshotUpdated").isEqualTo(false);
		assertThat(transactionRepository.count()).isZero();
	}

	@Test
	void rejectsMissingAccountEmptyFileAndMissingParameters() {
		byte[] validHeader = "Data,Valor,Identificador,Descrição\n".getBytes(StandardCharsets.UTF_8);

		assertThat(upload(99999L, "nubank.csv", validHeader))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		assertThat(upload(checkingAccount.getId(), "empty.csv", new byte[0]))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		var missingFile = assertThat(mockMvc.post()
				.uri("/api/imports")
				.contentType(MediaType.MULTIPART_FORM_DATA)
				.param("accountId", checkingAccount.getId().toString()))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		missingFile.extractingPath("$.detail").isEqualTo("Missing required part 'file'");

		var missingAccountId = assertThat(mockMvc.post()
				.uri("/api/imports")
				.multipart()
				.file(new MockMultipartFile("file", "nubank.csv", "text/csv", validHeader)))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		missingAccountId.extractingPath("$.detail").isEqualTo("Missing required parameter 'accountId'");
	}

	@Test
	void rejectsUnrecognizedMalformedAndIncompatibleStatements() throws IOException {
		byte[] unknown = "foo,bar,baz\n1,2,3\n".getBytes(StandardCharsets.UTF_8);
		assertThat(upload(checkingAccount.getId(), "unknown.csv", unknown))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		byte[] malformed = """
				Data,Valor,Identificador,Descrição
				01/11/2026,not-a-number,ext-1,Broken Row
				""".getBytes(StandardCharsets.UTF_8);
		var malformedBody = assertThat(upload(checkingAccount.getId(), "malformed.csv", malformed))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		malformedBody.extractingPath("$.detail").asString().contains("Line 2");

		byte[] checkingFixture = loadFixture("fixtures/nubank-checking-sample.csv");
		byte[] cardFixture = loadFixture("fixtures/nubank-credit-card-sample.csv");

		assertThat(upload(checkingAccount.getId(), "card.csv", cardFixture))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(upload(creditCardAccount.getId(), "checking.csv", checkingFixture))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(upload(savingsAccount.getId(), "checking.csv", checkingFixture))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(transactionRepository.count()).isZero();
	}

	@Test
	void rejectsOversizedFieldsAndMonetaryOverflowAtomically() {
		String longDescription = "A".repeat(501);
		byte[] descriptionTooLong = ("""
				Data,Valor,Identificador,Descrição
				01/11/2026,-10.00,valid-1,Ok Row
				02/11/2026,-20.00,valid-2,%s
				""".formatted(longDescription)).getBytes(StandardCharsets.UTF_8);
		assertThat(upload(checkingAccount.getId(), "long-desc.csv", descriptionTooLong))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(transactionRepository.count()).isZero();

		String longExternalId = "x".repeat(256);
		byte[] externalIdTooLong = ("""
				Data,Valor,Identificador,Descrição
				01/11/2026,-10.00,%s,Ok Description
				""".formatted(longExternalId)).getBytes(StandardCharsets.UTF_8);
		assertThat(upload(checkingAccount.getId(), "long-ext.csv", externalIdTooLong))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(transactionRepository.count()).isZero();

		byte[] amountOverflow = """
				Data,Valor,Identificador,Descrição
				01/11/2026,100000000000000000.00,overflow-1,Huge Amount
				""".getBytes(StandardCharsets.UTF_8);
		assertThat(upload(checkingAccount.getId(), "amount-overflow.csv", amountOverflow))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(transactionRepository.count()).isZero();

		byte[] snapshotOverflow = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				0,00;100,00;0,00;100000000000000000,00

				RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
				02-11-2026;Pix recebido Teste;900000000099;100,00;100,00
				""".getBytes(StandardCharsets.UTF_8);
		assertThat(upload(checkingAccount.getId(), "snapshot-overflow.csv", snapshotOverflow))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(transactionRepository.count()).isZero();
		assertThat(balanceSnapshotRepository.count()).isZero();
	}

	private MockMvcTester.MockMultipartMvcRequestBuilder upload(Long accountId, String filename, byte[] content) {
		MockMultipartFile file = new MockMultipartFile("file", filename, "text/csv", content);
		return mockMvc.post()
				.uri("/api/imports")
				.multipart()
				.file(file)
				.param("accountId", accountId.toString());
	}

	private byte[] loadFixture(String path) throws IOException {
		try (InputStream in = new ClassPathResource(path).getInputStream()) {
			return in.readAllBytes();
		}
	}

}
