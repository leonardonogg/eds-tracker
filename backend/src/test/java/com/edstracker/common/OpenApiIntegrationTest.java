package com.edstracker.common;

import com.edstracker.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class OpenApiIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Test
	void apiDocsReturnsOpenApiJsonWithTitle() {
		var body = assertThat(mockMvc.get().uri("/v3/api-docs"))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.info.title").isEqualTo("EDs Tracker API");
		body.extractingPath("$.openapi").asString().startsWith("3.");
		body.extractingPath("$.paths['/api/imports'].post").isNotNull();
	}

	@Test
	void swaggerUiLoadsSuccessfully() {
		assertThat(mockMvc.get().uri("/swagger-ui/index.html"))
				.hasStatusOk()
				.bodyText()
				.contains("Swagger UI");
	}

}
