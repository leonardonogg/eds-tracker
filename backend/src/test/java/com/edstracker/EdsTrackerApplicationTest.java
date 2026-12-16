package com.edstracker;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class EdsTrackerApplicationTest {

	@Autowired
	private JdbcClient jdbcClient;

	@Test
	void contextLoads() {
	}

	@Test
	void flywayBaselineMigrationIsApplied() {
		var applied = jdbcClient.sql("SELECT success FROM flyway_schema_history WHERE version = ?")
				.param("1")
				.query(Boolean.class)
				.optional();

		assertThat(applied).contains(true);
	}

}
