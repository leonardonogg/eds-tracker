package com.edstracker.common.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

	@Bean
	public OpenAPI edsTrackerOpenApi() {
		return new OpenAPI()
				.info(new Info()
						.title("EDs Tracker API")
						.version("v1")
						.description("Personal finance backend API for accounts, categories, transactions, balance reconciliation, and CSV statement imports."));
	}

}
