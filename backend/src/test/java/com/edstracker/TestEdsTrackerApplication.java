package com.edstracker;

import org.springframework.boot.SpringApplication;

public class TestEdsTrackerApplication {

	public static void main(String[] args) {
		SpringApplication.from(EdsTrackerApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
