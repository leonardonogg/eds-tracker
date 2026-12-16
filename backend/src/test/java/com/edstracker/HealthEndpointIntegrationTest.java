package com.edstracker;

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
class HealthEndpointIntegrationTest {

	@Autowired
	private MockMvcTester mockMvc;

	@Test
	void healthEndpointReportsUpWithDatabaseUp() {
		var body = assertThat(mockMvc.get().uri("/actuator/health"))
				.hasStatusOk()
				.bodyJson();

		body.extractingPath("$.status").isEqualTo("UP");
		body.extractingPath("$.components.db.status").isEqualTo("UP");
	}

}
