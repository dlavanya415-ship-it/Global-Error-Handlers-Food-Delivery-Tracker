package com.delivery.tracker;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "tracker.seed-on-startup=false",
        "tracker.dataset-size=0"
})
@AutoConfigureMockMvc
class EmptyDatasetIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void emptyDatasetReturnsSafeZeroedPageAndSummary() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)))
                .andExpect(jsonPath("$.totalElements", is(0)))
                .andExpect(jsonPath("$.totalPages", is(0)))
                .andExpect(jsonPath("$.empty", is(true)))
                .andExpect(jsonPath("$.first", is(true)))
                .andExpect(jsonPath("$.last", is(true)));

        mockMvc.perform(get("/api/v1/deliveries/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRecords", is(0)))
                .andExpect(jsonPath("$.averageEtaMinutes", is(0.0)));
    }
}
