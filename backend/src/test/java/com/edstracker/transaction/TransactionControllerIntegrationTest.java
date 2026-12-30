package com.edstracker.transaction;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.LongStream;

import com.edstracker.TestcontainersConfiguration;
import com.edstracker.account.Account;
import com.edstracker.account.AccountRepository;
import com.edstracker.account.AccountType;
import com.edstracker.category.Category;
import com.edstracker.category.CategoryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class TransactionControllerIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Autowired
	private TransactionRepository transactionRepository;

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private CategoryRepository categoryRepository;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	private Account primaryAccount;
	private Account secondaryAccount;
	private Category groceriesCategory;
	private Category salaryCategory;

	@BeforeEach
	void setUp() {
		transactionRepository.deleteAll();
		categoryRepository.deleteAll();
		accountRepository.deleteAll();

		primaryAccount = accountRepository.save(new Account("Nubank Checking", "Nubank", AccountType.CHECKING));
		secondaryAccount = accountRepository.save(new Account("Mercado Pago", "Mercado Pago", AccountType.CHECKING));
		groceriesCategory = categoryRepository.save(new Category("Groceries"));
		salaryCategory = categoryRepository.save(new Category("Salary"));
	}

	@Test
	void supportsFullCrudLifecycleWithTrimmingAndLocationHeader() {
		var createResult = mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "  Supermarket Run  ",
						  "amount": 125.5,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId(), groceriesCategory.getId()))
				.exchange();

		Transaction created = transactionRepository.findAll().getFirst();
		var createBody = assertThat(createResult)
				.hasStatus(201)
				.hasHeader("Location", "http://localhost/api/transactions/" + created.getId())
				.bodyJson();

		createBody.extractingPath("$.id").isEqualTo(created.getId().intValue());
		createBody.extractingPath("$.accountId").isEqualTo(primaryAccount.getId().intValue());
		createBody.extractingPath("$.accountName").isEqualTo("Nubank Checking");
		createBody.extractingPath("$.accountInstitution").isEqualTo("Nubank");
		createBody.extractingPath("$.accountType").isEqualTo("CHECKING");
		createBody.extractingPath("$.categoryId").isEqualTo(groceriesCategory.getId().intValue());
		createBody.extractingPath("$.categoryName").isEqualTo("Groceries");
		createBody.extractingPath("$.transactionDate").isEqualTo("2026-12-10");
		createBody.extractingPath("$.description").isEqualTo("Supermarket Run");
		createBody.extractingPath("$.amount").asNumber()
				.satisfies(amount -> assertThat(new BigDecimal(amount.toString())).isEqualByComparingTo("125.50"));
		createBody.extractingPath("$.type").isEqualTo("EXPENSE");
		createBody.extractingPath("$.direction").isEqualTo("OUTFLOW");
		createBody.extractingPath("$.externalId").isNull();
		createBody.extractingPath("$.createdAt").isNotNull();
		createBody.extractingPath("$.updatedAt").isNotNull();

		assertThat(created.getExternalId()).isNull();
		assertThat(created.getFingerprint()).isNull();
		assertThat(created.getAmount()).isEqualTo(new BigDecimal("125.50"));

		// Create without category
		var uncategorizedBody = assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-11",
						  "description": "Cash tip",
						  "amount": 20.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(201)
				.bodyJson();
		uncategorizedBody.extractingPath("$.categoryId").isNull();
		uncategorizedBody.extractingPath("$.categoryName").isNull();

		// GET /{id}
		var getBody = assertThat(mockMvc.get().uri("/api/transactions/{id}", created.getId()))
				.hasStatusOk()
				.bodyJson();
		getBody.extractingPath("$.id").isEqualTo(created.getId().intValue());
		getBody.extractingPath("$.accountName").isEqualTo("Nubank Checking");
		getBody.extractingPath("$.accountInstitution").isEqualTo("Nubank");
		getBody.extractingPath("$.accountType").isEqualTo("CHECKING");
		getBody.extractingPath("$.categoryName").isEqualTo("Groceries");

		// GET list response includes accountInstitution and accountType
		var listBody = assertThat(mockMvc.get().uri("/api/transactions"))
				.hasStatusOk()
				.bodyJson();
		listBody.extractingPath("$.content[*].accountInstitution")
				.asArray()
				.containsExactly("Nubank", "Nubank");
		listBody.extractingPath("$.content[*].accountType")
				.asArray()
				.containsExactly("CHECKING", "CHECKING");

		// PUT /{id} changing account (different institution and type) and clearing category
		Account creditCardAccount = accountRepository.save(new Account("Main", "Mercado Pago", AccountType.CREDIT_CARD));
		var updateBody = assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", created.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": null,
						  "transactionDate": "2026-12-12",
						  "description": "  Monthly Salary  ",
						  "amount": 5000.00,
						  "type": "INCOME",
						  "direction": "INFLOW"
						}
						""".formatted(creditCardAccount.getId())))
				.hasStatusOk()
				.bodyJson();

		updateBody.extractingPath("$.id").isEqualTo(created.getId().intValue());
		updateBody.extractingPath("$.accountId").isEqualTo(creditCardAccount.getId().intValue());
		updateBody.extractingPath("$.accountName").isEqualTo("Main");
		updateBody.extractingPath("$.accountInstitution").isEqualTo("Mercado Pago");
		updateBody.extractingPath("$.accountType").isEqualTo("CREDIT_CARD");
		updateBody.extractingPath("$.categoryId").isNull();
		updateBody.extractingPath("$.categoryName").isNull();
		updateBody.extractingPath("$.transactionDate").isEqualTo("2026-12-12");
		updateBody.extractingPath("$.description").isEqualTo("Monthly Salary");
		updateBody.extractingPath("$.amount").asNumber()
				.satisfies(amount -> assertThat(new BigDecimal(amount.toString())).isEqualByComparingTo("5000.00"));
		updateBody.extractingPath("$.type").isEqualTo("INCOME");
		updateBody.extractingPath("$.direction").isEqualTo("INFLOW");

		// PUT /{id} assigning a category again
		var recategorizeBody = assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", created.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": %d,
						  "transactionDate": "2026-12-12",
						  "description": "Monthly Salary",
						  "amount": 5000.00,
						  "type": "INCOME",
						  "direction": "INFLOW"
						}
						""".formatted(creditCardAccount.getId(), salaryCategory.getId())))
				.hasStatusOk()
				.bodyJson();
		recategorizeBody.extractingPath("$.categoryId").isEqualTo(salaryCategory.getId().intValue());
		recategorizeBody.extractingPath("$.categoryName").isEqualTo("Salary");

		// DELETE /{id}
		assertThat(mockMvc.delete().uri("/api/transactions/{id}", created.getId()))
				.hasStatus(204);

		assertThat(mockMvc.get().uri("/api/transactions/{id}", created.getId()))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void returns400ProblemDetailOnValidationErrors() {
		var nullBody = assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		nullBody.extractingPath("$.title").isEqualTo("Validation Failed");
		nullBody.extractingPath("$.errors.accountId").isNotNull();
		nullBody.extractingPath("$.errors.transactionDate").isNotNull();
		nullBody.extractingPath("$.errors.description").isNotNull();
		nullBody.extractingPath("$.errors.amount").isNotNull();
		nullBody.extractingPath("$.errors.type").isNotNull();
		nullBody.extractingPath("$.errors.direction").isNotNull();

		var blankAndLongBody = assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "   ",
						  "amount": 0,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		blankAndLongBody.extractingPath("$.errors.description").isNotNull();
		blankAndLongBody.extractingPath("$.errors.amount").isNotNull();

		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "%s",
						  "amount": -5.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId(), "x".repeat(501))))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.satisfies(json -> {
					assertThat(json).extractingPath("$.errors.description").asString().contains("500");
					assertThat(json).extractingPath("$.errors.amount").isNotNull();
				});

		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Too precise",
						  "amount": 10.123,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.errors.amount").isNotNull();
	}

	@Test
	void validatesTypeAndDirectionCompatibilityOnCreateAndUpdate() {
		// Invalid combinations on POST
		assertInvalidTypeDirectionPost("INCOME", "OUTFLOW");
		assertInvalidTypeDirectionPost("REFUND", "OUTFLOW");
		assertInvalidTypeDirectionPost("EXPENSE", "INFLOW");

		// Valid combinations including REFUND+INFLOW and TRANSFER/SAVING in both directions
		Transaction existing = saveTransaction(
				primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Refund", "15.00", TransactionType.REFUND, TransactionDirection.INFLOW, null, null
		);
		assertValidTypeDirectionPost("TRANSFER", "INFLOW");
		assertValidTypeDirectionPost("TRANSFER", "OUTFLOW");
		assertValidTypeDirectionPost("SAVING", "INFLOW");
		assertValidTypeDirectionPost("SAVING", "OUTFLOW");

		// Invalid combination on PUT
		var updateInvalid = assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", existing.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Bad update",
						  "amount": 15.00,
						  "type": "EXPENSE",
						  "direction": "INFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		updateInvalid.extractingPath("$.title").isEqualTo("Bad Request");
	}

	@Test
	void returns404ProblemDetailForMissingResources() {
		assertThat(mockMvc.get().uri("/api/transactions/{id}", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Resource Not Found");

		assertThat(mockMvc.delete().uri("/api/transactions/{id}", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Missing accountId on POST
		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": 99999,
						  "transactionDate": "2026-12-10",
						  "description": "Coffee",
						  "amount": 10.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						"""))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Missing categoryId on POST
		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": 99999,
						  "transactionDate": "2026-12-10",
						  "description": "Coffee",
						  "amount": 10.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		Transaction existing = saveTransaction(
				primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Lunch", "35.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);

		// Missing transaction ID on PUT
		assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", 99999L)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Updated",
						  "amount": 35.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Missing accountId on PUT
		assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", existing.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": 99999,
						  "transactionDate": "2026-12-10",
						  "description": "Updated",
						  "amount": 35.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						"""))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Missing categoryId on PUT
		assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", existing.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": 99999,
						  "transactionDate": "2026-12-10",
						  "description": "Updated",
						  "amount": 35.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void supportsFilteringCombinationsAndEscapesSearchWildcards() {
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 1),
				"Market 100% Fresh", "120.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 5),
				"Company_Payroll", "5000.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Cofrinho deposit", "300.00", TransactionType.SAVING, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, groceriesCategory, LocalDate.of(2026, 12, 15),
				"Bakery 1000", "25.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, null, LocalDate.of(2026, 12, 20),
				"Merchant refund", "40.00", TransactionType.REFUND, TransactionDirection.INFLOW, null, null);

		// accountId
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("accountId", secondaryAccount.getId().toString()),
				"Merchant refund", "Bakery 1000");

		// categoryId
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("categoryId", groceriesCategory.getId().toString()),
				"Bakery 1000", "Market 100% Fresh");

		// uncategorized=true
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("uncategorized", "true"),
				"Merchant refund", "Cofrinho deposit");

		// uncategorized=false
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("uncategorized", "false"),
				"Bakery 1000", "Company_Payroll", "Market 100% Fresh");

		// type and direction
		assertDescriptions(mockMvc.get().uri("/api/transactions")
						.queryParam("type", "EXPENSE")
						.queryParam("direction", "OUTFLOW"),
				"Bakery 1000", "Market 100% Fresh");

		// date range
		assertDescriptions(mockMvc.get().uri("/api/transactions")
						.queryParam("startDate", "2026-12-05")
						.queryParam("endDate", "2026-12-15"),
				"Bakery 1000", "Cofrinho deposit", "Company_Payroll");

		// case-insensitive search + blank search ignored
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("search", "  PAYROLL "),
				"Company_Payroll");
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("search", "   "),
				"Merchant refund", "Bakery 1000", "Cofrinho deposit", "Company_Payroll", "Market 100% Fresh");

		// LIKE wildcard escaping (% and _)
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("search", "100%"),
				"Market 100% Fresh");
		assertDescriptions(mockMvc.get().uri("/api/transactions").queryParam("search", "company_pay"),
				"Company_Payroll");

		// Combined filters
		assertDescriptions(mockMvc.get().uri("/api/transactions")
						.queryParam("accountId", primaryAccount.getId().toString())
						.queryParam("uncategorized", "true")
						.queryParam("startDate", "2026-12-01")
						.queryParam("endDate", "2026-12-31")
						.queryParam("search", "cofrinho"),
				"Cofrinho deposit");

		// Invalid date range -> 400
		assertThat(mockMvc.get().uri("/api/transactions")
				.queryParam("startDate", "2026-12-20")
				.queryParam("endDate", "2026-12-01"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);

		// Conflicting categoryId and uncategorized=true -> 400
		assertThat(mockMvc.get().uri("/api/transactions")
				.queryParam("categoryId", groceriesCategory.getId().toString())
				.queryParam("uncategorized", "true"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void supportsPaginationSortingAndRejectsUnknownSortField() {
		Transaction older = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 1),
				"Older", "50.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		Transaction sameDayFirst = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Same day first", "20.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		Transaction sameDaySecond = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Same day second", "100.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);

		// Default sort: transactionDate DESC, id DESC
		var page0 = assertThat(mockMvc.get().uri("/api/transactions?page=0&size=2"))
				.hasStatusOk()
				.bodyJson();
		page0.extractingPath("$.content[*].id")
				.asArray()
				.containsExactly(sameDaySecond.getId().intValue(), sameDayFirst.getId().intValue());
		page0.extractingPath("$.page").isEqualTo(0);
		page0.extractingPath("$.size").isEqualTo(2);
		page0.extractingPath("$.totalElements").isEqualTo(3);
		page0.extractingPath("$.totalPages").isEqualTo(2);
		page0.extractingPath("$.first").isEqualTo(true);
		page0.extractingPath("$.last").isEqualTo(false);

		var page1 = assertThat(mockMvc.get().uri("/api/transactions?page=1&size=2"))
				.hasStatusOk()
				.bodyJson();
		page1.extractingPath("$.content[*].id")
				.asArray()
				.containsExactly(older.getId().intValue());
		page1.extractingPath("$.first").isEqualTo(false);
		page1.extractingPath("$.last").isEqualTo(true);

		// Explicit sort by amount ascending
		var sortedByAmount = assertThat(mockMvc.get().uri("/api/transactions?sort=amount,asc"))
				.hasStatusOk()
				.bodyJson();
		sortedByAmount.extractingPath("$.content[*].description")
				.asArray()
				.containsExactly("Same day first", "Older", "Same day second");

		// Invalid sort property -> 400
		assertThat(mockMvc.get().uri("/api/transactions?sort=fingerprint,asc"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Bad Request");
	}

	@Test
	void capsPageSizeAt100() {
		var body = assertThat(mockMvc.get().uri("/api/transactions?size=500"))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.size").isEqualTo(100);
	}

	@Test
	void breaksEqualAmountTiesByIdDescOnCustomSort() {
		Transaction low = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 1),
				"Low", "20.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		Transaction tieFirst = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 5),
				"Tie first", "50.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		Transaction tieSecond = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 2),
				"Tie second", "50.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		Transaction high = saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 10),
				"High", "100.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);

		var body = assertThat(mockMvc.get().uri("/api/transactions?sort=amount,asc"))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.content[*].id")
				.asArray()
				.containsExactly(
						low.getId().intValue(),
						tieSecond.getId().intValue(),
						tieFirst.getId().intValue(),
						high.getId().intValue()
				);
	}

	@Test
	void returns400ProblemDetailForInvalidParametersAndMalformedBody() {
		var invalidPathId = assertThat(mockMvc.get().uri("/api/transactions/not-a-number"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidPathId.extractingPath("$.title").isEqualTo("Bad Request");
		invalidPathId.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'id'");

		var invalidEnumParam = assertThat(mockMvc.get().uri("/api/transactions?type=INVALID_TYPE"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidEnumParam.extractingPath("$.title").isEqualTo("Bad Request");
		invalidEnumParam.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'type'");

		var invalidDateParam = assertThat(mockMvc.get().uri("/api/transactions?startDate=not-a-date"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidDateParam.extractingPath("$.title").isEqualTo("Bad Request");
		invalidDateParam.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'startDate'");

		var malformedJson = assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{bad json"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		malformedJson.extractingPath("$.title").isEqualTo("Bad Request");
		malformedJson.extractingPath("$.detail").isEqualTo("Malformed request body or invalid field value");

		var invalidBodyEnum = assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Invalid enum",
						  "amount": 10.00,
						  "type": "BOGUS",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId())))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidBodyEnum.extractingPath("$.title").isEqualTo("Bad Request");
		invalidBodyEnum.extractingPath("$.detail").isEqualTo("Malformed request body or invalid field value");
	}

	@Test
	void returnsProblemDetailForUnknownEndpointAndUnsupportedMethod() {
		var notFoundBody = assertThat(mockMvc.get().uri("/api/nonexistent-endpoint"))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		notFoundBody.extractingPath("$.status").isEqualTo(404);
		notFoundBody.extractingPath("$.title").isEqualTo("Resource Not Found");
		notFoundBody.extractingPath("$.detail").isEqualTo("The requested endpoint does not exist");

		var methodNotAllowedResult = mockMvc.delete().uri("/api/transactions").exchange();
		var methodNotAllowedBody = assertThat(methodNotAllowedResult)
				.hasStatus(405)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		assertThat(methodNotAllowedResult.getResponse().getHeader("Allow")).isNotBlank();
		methodNotAllowedBody.extractingPath("$.status").isEqualTo(405);
		methodNotAllowedBody.extractingPath("$.title").isEqualTo("Method Not Allowed");
		methodNotAllowedBody.extractingPath("$.detail").isEqualTo("HTTP method 'DELETE' is not supported for this endpoint");
	}

	@Test
	void preservesExternalIdAndFingerprintOnUpdate() {
		String originalExternalId = "nu-ext-12345";
		String originalFingerprint = "a".repeat(64);
		Transaction imported = saveTransaction(
				primaryAccount, null, LocalDate.of(2026, 12, 8),
				"Imported Coffee", "15.75", TransactionType.EXPENSE, TransactionDirection.OUTFLOW,
				originalExternalId, originalFingerprint
		);

		var updateBody = assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", imported.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "categoryId": %d,
						  "transactionDate": "2026-12-09",
						  "description": "Specialty Coffee",
						  "amount": 18.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(primaryAccount.getId(), groceriesCategory.getId())))
				.hasStatusOk()
				.bodyJson();

		updateBody.extractingPath("$.externalId").isEqualTo(originalExternalId);
		updateBody.extractingPath("$.description").isEqualTo("Specialty Coffee");

		Transaction reloaded = transactionRepository.findById(imported.getId()).orElseThrow();
		assertThat(reloaded.getAccount().getId()).isEqualTo(primaryAccount.getId());
		assertThat(reloaded.getExternalId()).isEqualTo(originalExternalId);
		assertThat(reloaded.getFingerprint()).isEqualTo(originalFingerprint);
		assertThat(reloaded.getDescription()).isEqualTo("Specialty Coffee");
		assertThat(reloaded.getAmount()).isEqualTo(new BigDecimal("18.00"));
	}

	@Test
	void rejectsAccountChangeOnImportedTransactionUpdate() {
		String originalExternalId = "nu-ext-67890";
		String originalFingerprint = "b".repeat(64);
		Transaction imported = saveTransaction(
				primaryAccount, null, LocalDate.of(2026, 12, 8),
				"Imported Lunch", "30.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW,
				originalExternalId, originalFingerprint
		);

		var errorBody = assertThat(mockMvc.put()
				.uri("/api/transactions/{id}", imported.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-08",
						  "description": "Imported Lunch",
						  "amount": 30.00,
						  "type": "EXPENSE",
						  "direction": "OUTFLOW"
						}
						""".formatted(secondaryAccount.getId())))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		errorBody.extractingPath("$.title").isEqualTo("Bad Request");
		errorBody.extractingPath("$.detail").isEqualTo("Cannot change account of an imported transaction");

		Transaction reloaded = transactionRepository.findById(imported.getId()).orElseThrow();
		assertThat(reloaded.getAccount().getId()).isEqualTo(primaryAccount.getId());
		assertThat(reloaded.getExternalId()).isEqualTo(originalExternalId);
		assertThat(reloaded.getFingerprint()).isEqualTo(originalFingerprint);
	}

	@Test
	void summarizeReturnsZerosWhenEmptyOrNoMatches() {
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary"),
				"0.00", "0.00", "0.00", "0.00", "0.00", 0
		);

		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 11, 15),
				"November groceries", "95.50", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);

		assertSummary(
				mockMvc.get().uri("/api/transactions/summary")
						.queryParam("startDate", "2026-12-01")
						.queryParam("endDate", "2026-12-31"),
				"0.00", "0.00", "0.00", "0.00", "0.00", 0
		);
	}

	@Test
	void summarizeAggregatesMixedTypesAndExcludesTransfersAndSavings() {
		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 1),
				"Main salary", "5000.25", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 15),
				"Bonus", "1250.50", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 3),
				"Market", "120.40", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, groceriesCategory, LocalDate.of(2026, 12, 8),
				"Pharmacy", "79.95", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, null, LocalDate.of(2026, 12, 10),
				"Store refund", "25.10", TransactionType.REFUND, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 12),
				"Transfer out", "400.00", TransactionType.TRANSFER, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, null, LocalDate.of(2026, 12, 12),
				"Transfer in", "400.00", TransactionType.TRANSFER, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 14),
				"Savings deposit", "1000.00", TransactionType.SAVING, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 20),
				"Savings withdrawal", "250.00", TransactionType.SAVING, TransactionDirection.INFLOW, null, null);

		assertSummary(
				mockMvc.get().uri("/api/transactions/summary"),
				"6250.75", "200.35", "25.10", "175.25", "6075.50", 9
		);

		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("type", "TRANSFER"),
				"0.00", "0.00", "0.00", "0.00", "0.00", 2
		);

		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("type", "SAVING"),
				"0.00", "0.00", "0.00", "0.00", "0.00", 2
		);
	}

	@Test
	void summarizeHandlesRefundsExceedingExpenses() {
		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 1),
				"Small income", "100.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 2),
				"Groceries", "30.25", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 5),
				"Chargeback", "80.50", TransactionType.REFUND, TransactionDirection.INFLOW, null, null);

		assertSummary(
				mockMvc.get().uri("/api/transactions/summary"),
				"100.00", "30.25", "80.50", "-50.25", "150.25", 3
		);
	}

	@Test
	void summarizeMatchesListFiltersIncludingWildcardEscaping() {
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 11, 30),
				"Previous month", "90.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 1),
				"Market 100% Fresh", "120.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 5),
				"Company_Payroll", "5000.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, null, LocalDate.of(2026, 12, 10),
				"Cofrinho deposit", "300.00", TransactionType.SAVING, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, groceriesCategory, LocalDate.of(2026, 12, 31),
				"Bakery 1000", "25.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, null, LocalDate.of(2026, 12, 20),
				"Merchant refund", "40.00", TransactionType.REFUND, TransactionDirection.INFLOW, null, null);
		saveTransaction(secondaryAccount, groceriesCategory, LocalDate.of(2027, 1, 1),
				"Next month", "15.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);

		// accountId
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("accountId", secondaryAccount.getId().toString()),
				"0.00", "40.00", "40.00", "0.00", "0.00", 3
		);

		// categoryId
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("categoryId", groceriesCategory.getId().toString()),
				"0.00", "250.00", "0.00", "250.00", "-250.00", 4
		);

		// uncategorized=true / false
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("uncategorized", "true"),
				"0.00", "0.00", "40.00", "-40.00", "40.00", 2
		);
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("uncategorized", "false"),
				"5000.00", "250.00", "0.00", "250.00", "4750.00", 5
		);

		// type and direction
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary")
						.queryParam("type", "EXPENSE")
						.queryParam("direction", "OUTFLOW"),
				"0.00", "250.00", "0.00", "250.00", "-250.00", 4
		);

		// inclusive month boundaries
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary")
						.queryParam("startDate", "2026-12-01")
						.queryParam("endDate", "2026-12-31"),
				"5000.00", "145.00", "40.00", "105.00", "4895.00", 5
		);

		// case-insensitive search + blank search ignored
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("search", "  PAYROLL "),
				"5000.00", "0.00", "0.00", "0.00", "5000.00", 1
		);
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("search", "   "),
				"5000.00", "250.00", "40.00", "210.00", "4790.00", 7
		);

		// LIKE wildcard escaping (% and _)
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("search", "100%"),
				"0.00", "120.00", "0.00", "120.00", "-120.00", 1
		);
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary").queryParam("search", "company_pay"),
				"5000.00", "0.00", "0.00", "0.00", "5000.00", 1
		);

		// combined filters
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary")
						.queryParam("accountId", primaryAccount.getId().toString())
						.queryParam("categoryId", groceriesCategory.getId().toString())
						.queryParam("startDate", "2026-12-01")
						.queryParam("endDate", "2026-12-31")
						.queryParam("search", "market"),
				"0.00", "120.00", "0.00", "120.00", "-120.00", 1
		);
	}

	@Test
	void summarizeAggregatesAcrossAllPagesWhenOver20Rows() {
		for (int i = 1; i <= 25; i++) {
			saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, i),
					"Purchase " + i, "10.11", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		}

		// Confirm list endpoint still paginates at default size 20
		var listBody = assertThat(mockMvc.get().uri("/api/transactions"))
				.hasStatusOk()
				.bodyJson();
		listBody.extractingPath("$.content.length()").isEqualTo(20);
		listBody.extractingPath("$.totalElements").isEqualTo(25);

		// Confirm summary aggregates all 25 matching rows
		assertSummary(
				mockMvc.get().uri("/api/transactions/summary"),
				"0.00", "252.75", "0.00", "252.75", "-252.75", 25
		);
	}

	@Test
	void supportsMultiAccountIdsFilterOnListAndSummaryAndRejectsConflictWithAccountId() {
		Account nullInstAccount = accountRepository.save(new Account("Shared Card", null, AccountType.CREDIT_CARD));

		saveTransaction(primaryAccount, salaryCategory, LocalDate.of(2026, 12, 1),
				"Primary salary", "5000.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null);
		saveTransaction(primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 5),
				"Primary market", "120.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(secondaryAccount, groceriesCategory, LocalDate.of(2026, 12, 10),
				"Secondary pharmacy", "30.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(nullInstAccount, groceriesCategory, LocalDate.of(2026, 12, 12),
				"Card groceries", "80.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null);
		saveTransaction(nullInstAccount, null, LocalDate.of(2026, 12, 15),
				"Card refund", "20.00", TransactionType.REFUND, TransactionDirection.INFLOW, null, null);
		saveTransaction(nullInstAccount, null, LocalDate.of(2026, 12, 18),
				"Card payment transfer", "100.00", TransactionType.TRANSFER, TransactionDirection.INFLOW, null, null);

		String commaIds = primaryAccount.getId() + "," + nullInstAccount.getId();

		// Comma-separated accountIds on list endpoint (also confirms null accountInstitution serializes cleanly)
		var commaListBody = assertThat(mockMvc.get()
				.uri("/api/transactions")
				.queryParam("accountIds", commaIds))
				.hasStatusOk()
				.bodyJson();
		commaListBody.extractingPath("$.content[*].description")
				.asArray()
				.containsExactly(
						"Card payment transfer",
						"Card refund",
						"Card groceries",
						"Primary market",
						"Primary salary"
				);
		commaListBody.extractingPath("$.content[0].accountInstitution").isNull();

		// Repeated accountIds query params on list endpoint
		assertDescriptions(
				mockMvc.get()
						.uri("/api/transactions")
						.queryParam("accountIds", primaryAccount.getId().toString())
						.queryParam("accountIds", nullInstAccount.getId().toString()),
				"Card payment transfer",
				"Card refund",
				"Card groceries",
				"Primary market",
				"Primary salary"
		);

		// Comma-separated and repeated accountIds on summary endpoint
		assertSummary(
				mockMvc.get()
						.uri("/api/transactions/summary")
						.queryParam("accountIds", commaIds),
				"5000.00", "200.00", "20.00", "180.00", "4820.00", 5
		);
		assertSummary(
				mockMvc.get()
						.uri("/api/transactions/summary")
						.queryParam("accountIds", primaryAccount.getId().toString())
						.queryParam("accountIds", nullInstAccount.getId().toString()),
				"5000.00", "200.00", "20.00", "180.00", "4820.00", 5
		);

		// Empty accountIds behaves as unfiltered
		assertDescriptions(
				mockMvc.get()
						.uri("/api/transactions")
						.queryParam("accountIds", ""),
				"Card payment transfer",
				"Card refund",
				"Card groceries",
				"Secondary pharmacy",
				"Primary market",
				"Primary salary"
		);

		// Combining accountId with empty accountIds does not conflict
		assertDescriptions(
				mockMvc.get()
						.uri("/api/transactions")
						.queryParam("accountId", secondaryAccount.getId().toString())
						.queryParam("accountIds", ""),
				"Secondary pharmacy"
		);

		// Combining accountId and non-empty accountIds -> 400 on list and summary
		var listConflict = assertThat(mockMvc.get()
				.uri("/api/transactions")
				.queryParam("accountId", primaryAccount.getId().toString())
				.queryParam("accountIds", secondaryAccount.getId().toString()))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		listConflict.extractingPath("$.title").isEqualTo("Bad Request");
		listConflict.extractingPath("$.detail").isEqualTo("Cannot filter by both accountId and accountIds");

		var summaryConflict = assertThat(mockMvc.get()
				.uri("/api/transactions/summary")
				.queryParam("accountId", primaryAccount.getId().toString())
				.queryParam("accountIds", secondaryAccount.getId().toString()))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		summaryConflict.extractingPath("$.title").isEqualTo("Bad Request");
		summaryConflict.extractingPath("$.detail").isEqualTo("Cannot filter by both accountId and accountIds");

		// Invalid accountIds value -> 400 ProblemDetail
		var invalidIds = assertThat(mockMvc.get()
				.uri("/api/transactions")
				.queryParam("accountIds", "not-a-number"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidIds.extractingPath("$.title").isEqualTo("Bad Request");
		invalidIds.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'accountIds'");
	}

	@Test
	void summarizeReturns400ProblemDetailForInvalidFilters() {
		assertThat(mockMvc.get().uri("/api/transactions/summary")
				.queryParam("startDate", "2026-12-20")
				.queryParam("endDate", "2026-12-01"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Bad Request");

		assertThat(mockMvc.get().uri("/api/transactions/summary")
				.queryParam("categoryId", groceriesCategory.getId().toString())
				.queryParam("uncategorized", "true"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Bad Request");

		var invalidEnumParam = assertThat(mockMvc.get().uri("/api/transactions/summary?type=INVALID_TYPE"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidEnumParam.extractingPath("$.title").isEqualTo("Bad Request");
		invalidEnumParam.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'type'");

		var invalidDateParam = assertThat(mockMvc.get().uri("/api/transactions/summary?startDate=not-a-date"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		invalidDateParam.extractingPath("$.title").isEqualTo("Bad Request");
		invalidDateParam.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'startDate'");
	}

	@Test
	void bulkUpdateCategorySetsAndClearsAtomicallyWithDeduplication() {
		Transaction alreadyCategorized = saveTransaction(
				primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 1),
				"Market", "50.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);
		Transaction imported = saveTransaction(
				primaryAccount, salaryCategory, LocalDate.of(2026, 12, 2),
				"Imported purchase", "80.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW,
				"ext-bulk-1", "c".repeat(64)
		);
		Transaction uncategorized = saveTransaction(
				secondaryAccount, null, LocalDate.of(2026, 12, 3),
				"Coffee", "12.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);
		Transaction untouched = saveTransaction(
				secondaryAccount, salaryCategory, LocalDate.of(2026, 12, 4),
				"Untouched salary", "3000.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null
		);

		jdbcTemplate.update(
				"UPDATE transactions SET updated_at = updated_at - INTERVAL '1 hour' WHERE id = ?",
				imported.getId()
		);
		Instant importedUpdatedBefore = transactionRepository.findById(imported.getId())
				.orElseThrow()
				.getUpdatedAt();

		// Set category with duplicate ID in payload
		assertThat(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d, %d, %d, %d],
						  "categoryId": %d
						}
						""".formatted(
						alreadyCategorized.getId(),
						alreadyCategorized.getId(),
						imported.getId(),
						uncategorized.getId(),
						groceriesCategory.getId()
				)))
				.hasStatusOk()
				.bodyJson()
				.isStrictlyEqualTo("""
						{
						  "affectedCount": 3
						}
						""");

		Transaction reloadedAlready = transactionRepository.findWithDetailsById(alreadyCategorized.getId()).orElseThrow();
		Transaction reloadedImported = transactionRepository.findWithDetailsById(imported.getId()).orElseThrow();
		Transaction reloadedUncategorized = transactionRepository.findWithDetailsById(uncategorized.getId()).orElseThrow();
		Transaction reloadedUntouched = transactionRepository.findWithDetailsById(untouched.getId()).orElseThrow();

		assertThat(reloadedAlready.getCategory().getId()).isEqualTo(groceriesCategory.getId());
		assertThat(reloadedImported.getCategory().getId()).isEqualTo(groceriesCategory.getId());
		assertThat(reloadedImported.getExternalId()).isEqualTo("ext-bulk-1");
		assertThat(reloadedImported.getFingerprint()).isEqualTo("c".repeat(64));
		assertThat(reloadedImported.getUpdatedAt()).isAfter(importedUpdatedBefore);
		assertThat(reloadedUncategorized.getCategory().getId()).isEqualTo(groceriesCategory.getId());
		assertThat(reloadedUntouched.getCategory().getId()).isEqualTo(salaryCategory.getId());

		// Clear category with explicit null
		assertThat(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d, %d],
						  "categoryId": null
						}
						""".formatted(alreadyCategorized.getId(), imported.getId())))
				.hasStatusOk()
				.bodyJson()
				.isStrictlyEqualTo("""
						{
						  "affectedCount": 2
						}
						""");

		assertThat(transactionRepository.findWithDetailsById(alreadyCategorized.getId()).orElseThrow().getCategory()).isNull();
		assertThat(transactionRepository.findWithDetailsById(imported.getId()).orElseThrow().getCategory()).isNull();
		assertThat(transactionRepository.findWithDetailsById(uncategorized.getId()).orElseThrow().getCategory().getId())
				.isEqualTo(groceriesCategory.getId());

		// Clear category with omitted categoryId
		assertThat(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d]
						}
						""".formatted(uncategorized.getId())))
				.hasStatusOk()
				.bodyJson()
				.isStrictlyEqualTo("""
						{
						  "affectedCount": 1
						}
						""");

		assertThat(transactionRepository.findWithDetailsById(uncategorized.getId()).orElseThrow().getCategory()).isNull();
		assertThat(transactionRepository.findWithDetailsById(untouched.getId()).orElseThrow().getCategory().getId())
				.isEqualTo(salaryCategory.getId());
	}

	@Test
	void bulkDeleteRemovesRequestedTransactionsWithDeduplication() {
		Transaction first = saveTransaction(
				primaryAccount, groceriesCategory, LocalDate.of(2026, 12, 1),
				"First", "25.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);
		Transaction second = saveTransaction(
				secondaryAccount, null, LocalDate.of(2026, 12, 2),
				"Second", "40.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);
		Transaction survivor = saveTransaction(
				primaryAccount, salaryCategory, LocalDate.of(2026, 12, 3),
				"Survivor", "500.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null
		);

		assertThat(mockMvc.post()
				.uri("/api/transactions/bulk-delete")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d, %d, %d]
						}
						""".formatted(first.getId(), first.getId(), second.getId())))
				.hasStatusOk()
				.bodyJson()
				.isStrictlyEqualTo("""
						{
						  "affectedCount": 2
						}
						""");

		assertThat(transactionRepository.findById(first.getId())).isEmpty();
		assertThat(transactionRepository.findById(second.getId())).isEmpty();
		assertThat(transactionRepository.findById(survivor.getId())).isPresent();
	}

	@Test
	void bulkEndpointsRollBackAndReturn404WhenAnyTransactionOrCategoryIsMissing() {
		Transaction first = saveTransaction(
				primaryAccount, salaryCategory, LocalDate.of(2026, 12, 1),
				"Keep me", "100.00", TransactionType.INCOME, TransactionDirection.INFLOW, null, null
		);

		// bulk-category with one missing transaction ID rolls back update on valid ID
		var missingTxCategoryBody = assertThat(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d, 99999],
						  "categoryId": %d
						}
						""".formatted(first.getId(), groceriesCategory.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		missingTxCategoryBody.extractingPath("$.title").isEqualTo("Resource Not Found");
		assertThat(transactionRepository.findWithDetailsById(first.getId()).orElseThrow().getCategory().getId())
				.isEqualTo(salaryCategory.getId());

		// bulk-category with missing categoryId returns 404 and leaves transaction unchanged
		var missingCategoryBody = assertThat(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d],
						  "categoryId": 99999
						}
						""".formatted(first.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		missingCategoryBody.extractingPath("$.title").isEqualTo("Resource Not Found");
		assertThat(transactionRepository.findWithDetailsById(first.getId()).orElseThrow().getCategory().getId())
				.isEqualTo(salaryCategory.getId());

		// bulk-delete with one missing transaction ID rolls back delete on valid ID
		var missingTxDeleteBody = assertThat(mockMvc.post()
				.uri("/api/transactions/bulk-delete")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "ids": [%d, 99999]
						}
						""".formatted(first.getId())))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		missingTxDeleteBody.extractingPath("$.title").isEqualTo("Resource Not Found");
		assertThat(transactionRepository.findById(first.getId())).isPresent();
	}

	@Test
	void bulkEndpointsReturn400ProblemDetailOnValidationErrors() {
		Transaction existing = saveTransaction(
				primaryAccount, null, LocalDate.of(2026, 12, 1),
				"Existing", "10.00", TransactionType.EXPENSE, TransactionDirection.OUTFLOW, null, null
		);
		String tooManyIds = LongStream.rangeClosed(1, 101)
				.mapToObj(Long::toString)
				.collect(Collectors.joining(", "));

		// Empty and missing ids
		for (String payload : new String[] { "{\"ids\": []}", "{}" }) {
			assertBulkValidationError(mockMvc.patch()
					.uri("/api/transactions/bulk-category")
					.contentType(MediaType.APPLICATION_JSON)
					.content(payload), "ids");
			assertBulkValidationError(mockMvc.post()
					.uri("/api/transactions/bulk-delete")
					.contentType(MediaType.APPLICATION_JSON)
					.content(payload), "ids");
		}

		// More than 100 IDs
		assertBulkValidationError(mockMvc.patch()
				.uri("/api/transactions/bulk-category")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{ "ids": [%s], "categoryId": %d }
						""".formatted(tooManyIds, groceriesCategory.getId())), "ids");
		assertBulkValidationError(mockMvc.post()
				.uri("/api/transactions/bulk-delete")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{ "ids": [%s] }
						""".formatted(tooManyIds)), "ids");

		// Zero, negative, and null elements
		for (String invalidIds : new String[] { "[0]", "[-1]", "[%d, null]".formatted(existing.getId()) }) {
			String expectedField = invalidIds.contains("null") ? "ids[1]" : "ids[0]";
			assertBulkValidationError(mockMvc.patch()
					.uri("/api/transactions/bulk-category")
					.contentType(MediaType.APPLICATION_JSON)
					.content("""
							{ "ids": %s, "categoryId": %d }
							""".formatted(invalidIds, groceriesCategory.getId())), expectedField);
			assertBulkValidationError(mockMvc.post()
					.uri("/api/transactions/bulk-delete")
					.contentType(MediaType.APPLICATION_JSON)
					.content("""
							{ "ids": %s }
							""".formatted(invalidIds)), expectedField);
		}
	}

	private void assertBulkValidationError(MockMvcTester.MockMvcRequestBuilder request, String expectedErrorField) {
		var body = assertThat(request)
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		body.extractingPath("$.title").isEqualTo("Validation Failed");
		body.extractingPath("$.errors['" + expectedErrorField + "']").isNotNull();
	}

	private void assertSummary(
			MockMvcTester.MockMvcRequestBuilder request,
			String totalIncome,
			String totalExpenses,
			String totalRefunds,
			String netSpending,
			String netCashFlow,
			int transactionCount
	) {
		var result = request.exchange();
		assertThat(result)
				.hasStatusOk()
				.bodyJson()
				.isStrictlyEqualTo("""
						{
						  "totalIncome": %s,
						  "totalExpenses": %s,
						  "totalRefunds": %s,
						  "netSpending": %s,
						  "netCashFlow": %s,
						  "transactionCount": %d
						}
						""".formatted(totalIncome, totalExpenses, totalRefunds, netSpending, netCashFlow, transactionCount));

		String rawBody = assertThat(result).bodyText().actual();
		assertExactJsonNumber(rawBody, "totalIncome", totalIncome);
		assertExactJsonNumber(rawBody, "totalExpenses", totalExpenses);
		assertExactJsonNumber(rawBody, "totalRefunds", totalRefunds);
		assertExactJsonNumber(rawBody, "netSpending", netSpending);
		assertExactJsonNumber(rawBody, "netCashFlow", netCashFlow);
		assertExactJsonNumber(rawBody, "transactionCount", Integer.toString(transactionCount));
	}

	private void assertExactJsonNumber(String rawJson, String field, String expected) {
		Pattern pattern = Pattern.compile("\"" + Pattern.quote(field) + "\"\\s*:\\s*" + Pattern.quote(expected) + "(?=[,\\}])");
		assertThat(rawJson).matches(s -> pattern.matcher(s).find());
	}

	private void assertInvalidTypeDirectionPost(String type, String direction) {
		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Invalid pair",
						  "amount": 10.00,
						  "type": "%s",
						  "direction": "%s"
						}
						""".formatted(primaryAccount.getId(), type, direction)))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Bad Request");
	}

	private void assertValidTypeDirectionPost(String type, String direction) {
		assertThat(mockMvc.post()
				.uri("/api/transactions")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "accountId": %d,
						  "transactionDate": "2026-12-10",
						  "description": "Valid pair",
						  "amount": 10.00,
						  "type": "%s",
						  "direction": "%s"
						}
						""".formatted(primaryAccount.getId(), type, direction)))
				.hasStatus(201);
	}

	private void assertDescriptions(MockMvcTester.MockMvcRequestBuilder request, String... expectedDescriptions) {
		assertThat(request)
				.hasStatusOk()
				.bodyJson()
				.extractingPath("$.content[*].description")
				.asArray()
				.containsExactly((Object[]) expectedDescriptions);
	}

	private Transaction saveTransaction(
			Account account,
			Category category,
			LocalDate date,
			String description,
			String amount,
			TransactionType type,
			TransactionDirection direction,
			String externalId,
			String fingerprint
	) {
		return transactionRepository.save(new Transaction(
				account,
				category,
				date,
				description,
				new BigDecimal(amount),
				type,
				direction,
				externalId,
				fingerprint
		));
	}

}
