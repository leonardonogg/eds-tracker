package com.edstracker.category;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.edstracker.TestcontainersConfiguration;
import com.edstracker.account.Account;
import com.edstracker.account.AccountRepository;
import com.edstracker.account.AccountType;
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
class CategoryControllerIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Autowired
	private CategoryRepository categoryRepository;

	@Autowired
	private AccountRepository accountRepository;

	@Autowired
	private TransactionRepository transactionRepository;

	@BeforeEach
	void cleanUp() {
		transactionRepository.deleteAll();
		accountRepository.deleteAll();
		categoryRepository.deleteAll();
	}

	@Test
	void supportsFullCrudLifecycleWithTrimmingAndSorting() {
		var createResult = mockMvc.post()
				.uri("/api/categories")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  Groceries  "
						}
						""")
				.exchange();

		Long groceriesId = categoryRepository.findAll().getFirst().getId();
		var createBody = assertThat(createResult)
				.hasStatus(201)
				.hasHeader("Location", "http://localhost/api/categories/" + groceriesId)
				.bodyJson();
		createBody.extractingPath("$.id").isEqualTo(groceriesId.intValue());
		createBody.extractingPath("$.name").isEqualTo("Groceries");
		createBody.extractingPath("$.createdAt").isNotNull();
		createBody.extractingPath("$.updatedAt").isNotNull();

		categoryRepository.save(new Category("utilities"));
		categoryRepository.save(new Category("Dining"));

		var listBody = assertThat(mockMvc.get().uri("/api/categories"))
				.hasStatusOk()
				.bodyJson();
		listBody.extractingPath("$[*].name")
				.asArray()
				.containsExactly("Dining", "Groceries", "utilities");

		// Same-category casing change and trimming should succeed
		var updateBody = assertThat(mockMvc.put()
				.uri("/api/categories/{id}", groceriesId)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  groceries  "
						}
						"""))
				.hasStatusOk()
				.bodyJson();
		updateBody.extractingPath("$.id").isEqualTo(groceriesId.intValue());
		updateBody.extractingPath("$.name").isEqualTo("groceries");

		assertThat(mockMvc.delete().uri("/api/categories/{id}", groceriesId))
				.hasStatus(204);
		assertThat(categoryRepository.findById(groceriesId)).isEmpty();
	}

	@Test
	void returns400ProblemDetailOnValidationErrors() {
		var blankBody = assertThat(mockMvc.post()
				.uri("/api/categories")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "   "
						}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		blankBody.extractingPath("$.status").isEqualTo(400);
		blankBody.extractingPath("$.title").isEqualTo("Validation Failed");
		blankBody.extractingPath("$.errors.name").isNotNull();

		String tooLongName = "c".repeat(101);
		var sizeBody = assertThat(mockMvc.post()
				.uri("/api/categories")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "%s"
						}
						""".formatted(tooLongName)))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		sizeBody.extractingPath("$.errors.name").asString().contains("100");

		// Padded value whose trimmed length fits column limit should succeed
		String maxName = "c".repeat(100);
		assertThat(mockMvc.post()
				.uri("/api/categories")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  %s  "
						}
						""".formatted(maxName)))
				.hasStatus(201)
				.bodyJson()
				.extractingPath("$.name").isEqualTo(maxName);
	}

	@Test
	void returns404ProblemDetailForMissingIds() {
		assertThat(mockMvc.put()
				.uri("/api/categories/{id}", 99999L)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "Updated"
						}
						"""))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson()
				.extractingPath("$.title").isEqualTo("Resource Not Found");

		assertThat(mockMvc.delete().uri("/api/categories/{id}", 99999L))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void returns409ProblemDetailOnCaseInsensitiveDuplicateName() {
		categoryRepository.save(new Category("Transport"));
		Category second = categoryRepository.save(new Category("Health"));

		var createConflict = assertThat(mockMvc.post()
				.uri("/api/categories")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  transport  "
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		createConflict.extractingPath("$.status").isEqualTo(409);
		createConflict.extractingPath("$.title").isEqualTo("Conflict");

		var updateConflict = assertThat(mockMvc.put()
				.uri("/api/categories/{id}", second.getId())
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "name": "  TRANSPORT "
						}
						"""))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();
		updateConflict.extractingPath("$.status").isEqualTo(409);
		updateConflict.extractingPath("$.title").isEqualTo("Conflict");

		assertThat(categoryRepository.findById(second.getId())).get()
				.extracting(Category::getName).isEqualTo("Health");
	}

	@Test
	void deletingCategorySetsNullOnLinkedTransactions() {
		Account account = accountRepository.save(new Account("Main Checking", "Nubank", AccountType.CHECKING));
		Category category = categoryRepository.save(new Category("Dining"));
		Transaction tx = transactionRepository.save(new Transaction(
				account,
				category,
				LocalDate.of(2026, 12, 10),
				"Lunch",
				new BigDecimal("45.00"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null,
				null
		));

		assertThat(mockMvc.delete().uri("/api/categories/{id}", category.getId()))
				.hasStatus(204);

		assertThat(categoryRepository.findById(category.getId())).isEmpty();
		Transaction reloaded = transactionRepository.findById(tx.getId()).orElseThrow();
		assertThat(reloaded.getCategory()).isNull();
	}

}
