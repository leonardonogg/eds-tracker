package com.edstracker.common.exception;

import java.math.BigDecimal;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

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

	}

}
