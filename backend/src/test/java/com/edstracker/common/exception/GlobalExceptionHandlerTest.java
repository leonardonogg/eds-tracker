package com.edstracker.common.exception;

import java.math.BigDecimal;

import com.edstracker.importer.parser.StatementParseException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.MultipartFile;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

	private MockMvcTester mockMvc;

	@BeforeEach
	void setUp() {
		mockMvc = MockMvcTester.create(
				MockMvcBuilders.standaloneSetup(new StubController())
						.setControllerAdvice(new GlobalExceptionHandler())
						.build()
		);
	}

	@Test
	void resourceNotFoundReturns404ProblemDetail() {
		var body = assertThat(mockMvc.get().uri("/test/not-found"))
				.hasStatus(404)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(404);
		body.extractingPath("$.title").isEqualTo("Resource Not Found");
		body.extractingPath("$.detail").isEqualTo("Account 99 not found");
	}

	@Test
	void badRequestReturns400ProblemDetail() {
		var body = assertThat(mockMvc.get().uri("/test/bad-request"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Invalid account type");
	}

	@Test
	void conflictReturns409ProblemDetail() {
		var body = assertThat(mockMvc.get().uri("/test/conflict"))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(409);
		body.extractingPath("$.title").isEqualTo("Conflict");
		body.extractingPath("$.detail").isEqualTo("Account name already exists");
	}

	@Test
	void validationFailureReturns400ProblemDetailWithFieldErrors() {
		var body = assertThat(mockMvc.post()
				.uri("/test/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"name": " ", "amount": -10.50}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Validation Failed");
		body.extractingPath("$.detail").isEqualTo("One or more fields have invalid values");
		body.extractingPath("$.errors.name").asString()
				.contains("must not be blank")
				.contains("must be at least 3 characters")
				.contains("; ");
		body.extractingPath("$.errors.amount").isEqualTo("must be positive");
	}

	@Test
	void methodArgumentTypeMismatchReturns400ProblemDetailWithSafeMessage() {
		var body = assertThat(mockMvc.get().uri("/test/type-mismatch/not-a-number"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Invalid value for parameter 'id'");
		body.extractingPath("$.detail").asString()
				.doesNotContain("java.lang.Long")
				.doesNotContain("NumberFormatException");
	}

	@Test
	void unreadableHttpMessageReturns400ProblemDetailWithSafeMessage() {
		var malformedJsonBody = assertThat(mockMvc.post()
				.uri("/test/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{not-json"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		malformedJsonBody.extractingPath("$.status").isEqualTo(400);
		malformedJsonBody.extractingPath("$.title").isEqualTo("Bad Request");
		malformedJsonBody.extractingPath("$.detail").isEqualTo("Malformed request body or invalid field value");

		var invalidFieldTypeBody = assertThat(mockMvc.post()
				.uri("/test/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"name": "Valid", "amount": "not-a-number"}
						"""))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		invalidFieldTypeBody.extractingPath("$.status").isEqualTo(400);
		invalidFieldTypeBody.extractingPath("$.title").isEqualTo("Bad Request");
		invalidFieldTypeBody.extractingPath("$.detail").isEqualTo("Malformed request body or invalid field value");
	}

	@Test
	void dataIntegrityViolationReturns409ProblemDetailWithoutLeakingDbDetails() {
		var body = assertThat(mockMvc.get().uri("/test/data-integrity"))
				.hasStatus(409)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(409);
		body.extractingPath("$.title").isEqualTo("Conflict");
		body.extractingPath("$.detail").isEqualTo("Operation conflicts with existing data");
		body.extractingPath("$.detail").asString()
				.doesNotContain("uq_accounts_name_lower")
				.doesNotContain("duplicate key");
	}

	@Test
	void missingRequestParameterReturns400ProblemDetailWithSafeMessage() {
		var body = assertThat(mockMvc.get().uri("/test/required-param"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Missing required parameter 'filter'");
	}

	@Test
	void methodNotSupportedReturns405ProblemDetailWithAllowHeader() {
		var result = mockMvc.post().uri("/test/required-param").exchange();
		var body = assertThat(result)
				.hasStatus(405)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		assertThat(result.getResponse().getHeader("Allow")).contains("GET");
		body.extractingPath("$.status").isEqualTo(405);
		body.extractingPath("$.title").isEqualTo("Method Not Allowed");
		body.extractingPath("$.detail").isEqualTo("HTTP method 'POST' is not supported for this endpoint");
	}

	@Test
	void statementParseExceptionReturns400ProblemDetail() {
		var body = assertThat(mockMvc.get().uri("/test/statement-parse-error"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Line 2: Invalid amount 'abc'");
	}

	@Test
	void missingRequestPartReturns400ProblemDetailWithSafeMessage() {
		var body = assertThat(mockMvc.post()
				.uri("/test/upload")
				.contentType(MediaType.MULTIPART_FORM_DATA))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Missing required part 'file'");
	}

	@Test
	void maxUploadSizeExceededReturns413ProblemDetail() {
		var body = assertThat(mockMvc.get().uri("/test/max-upload-size"))
				.hasStatus(413)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(413);
		body.extractingPath("$.title").isEqualTo("Content Too Large");
		body.extractingPath("$.detail").isEqualTo("Uploaded file exceeds the maximum allowed size");
	}

	@Test
	void multipartExceptionReturns400ProblemDetailWithSafeMessage() {
		var body = assertThat(mockMvc.get().uri("/test/multipart-error"))
				.hasStatus(400)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(400);
		body.extractingPath("$.title").isEqualTo("Bad Request");
		body.extractingPath("$.detail").isEqualTo("Invalid or malformed multipart request");
		body.extractingPath("$.detail").asString()
				.doesNotContain("Current request is not a multipart request");
	}

	@Test
	void mediaTypeNotSupportedReturns415ProblemDetailWithSafeMessage() {
		var body = assertThat(mockMvc.post()
				.uri("/test/upload")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
				.hasStatus(415)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(415);
		body.extractingPath("$.title").isEqualTo("Unsupported Media Type");
		body.extractingPath("$.detail").isEqualTo("Content type is not supported for this endpoint");
		body.extractingPath("$.detail").asString()
				.doesNotContain("application/json");
	}

	@Test
	void mediaTypeNotAcceptableReturns406WithoutBody() {
		assertThat(mockMvc.get()
				.uri("/test/json")
				.accept(MediaType.parseMediaType("text/csv")))
				.hasStatus(406)
				.bodyText()
				.isEmpty();
	}

	@Test
	void unexpectedExceptionReturns500ProblemDetailWithoutLeakingDetails() {
		var body = assertThat(mockMvc.get().uri("/test/unexpected-error"))
				.hasStatus(500)
				.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
				.bodyJson();

		body.extractingPath("$.status").isEqualTo(500);
		body.extractingPath("$.title").isEqualTo("Internal Server Error");
		body.extractingPath("$.detail").isEqualTo("An unexpected error occurred");
		body.extractingPath("$.detail").asString()
				.doesNotContain("Sensitive")
				.doesNotContain("credentials")
				.doesNotContain("IllegalStateException");
	}

	private record SampleRequest(
			@NotBlank(message = "must not be blank")
			@Size(min = 3, message = "must be at least 3 characters")
			String name,
			@Positive(message = "must be positive") BigDecimal amount
	) {
	}

	@RestController
	private static class StubController {

		@GetMapping("/test/not-found")
		void notFound() {
			throw new ResourceNotFoundException("Account 99 not found");
		}

		@GetMapping("/test/bad-request")
		void badRequest() {
			throw new BadRequestException("Invalid account type");
		}

		@GetMapping("/test/conflict")
		void conflict() {
			throw new ConflictException("Account name already exists");
		}

		@PostMapping("/test/validate")
		void validate(@Valid @RequestBody SampleRequest request) {
		}

		@GetMapping("/test/type-mismatch/{id}")
		void typeMismatch(@PathVariable Long id) {
		}

		@GetMapping("/test/data-integrity")
		void dataIntegrity() {
			throw new DataIntegrityViolationException(
					"ERROR: duplicate key value violates unique constraint \"uq_accounts_name_lower\""
			);
		}

		@GetMapping("/test/required-param")
		void requiredParam(@RequestParam String filter) {
		}

		@GetMapping("/test/statement-parse-error")
		void statementParseError() {
			throw new StatementParseException("Line 2: Invalid amount 'abc'");
		}

		@PostMapping(path = "/test/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
		void upload(@RequestPart("file") MultipartFile file) {
		}

		@GetMapping("/test/max-upload-size")
		void maxUploadSize() {
			throw new MaxUploadSizeExceededException(1_048_576L);
		}

		@GetMapping("/test/multipart-error")
		void multipartError() {
			throw new MultipartException("Current request is not a multipart request");
		}

		@GetMapping(path = "/test/json", produces = MediaType.APPLICATION_JSON_VALUE)
		SampleRequest json() {
			return new SampleRequest("Valid", new BigDecimal("10.00"));
		}

		@GetMapping("/test/unexpected-error")
		void unexpectedError() {
			throw new IllegalStateException("Sensitive internal database credentials");
		}

	}

}
